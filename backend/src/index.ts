/**
 * backend/src/index.ts
 * เซิร์ฟเวอร์หลักของร้านค้า VOID® Streetwear (Node.js + Express + PostgreSQL)
 * - Public API: ดึงรายการสินค้า/หมวดหมู่, สร้างคำสั่งซื้อ (ตัดสต็อกแบบ Transaction + ล็อกแถวกัน Race Condition),
 *   ยืนยันการโอน QR PromptPay ภายใน 240 วินาที, และตรวจสอบสถานะคำสั่งซื้อของลูกค้า
 * - Background Sweep: ตรวจและยกเลิกออเดอร์ QR ที่หมดเวลาอัตโนมัติพร้อมคืนสต็อก
 * - Admin API (JWT): ล็อกอินแอดมิน, เพิ่ม/แก้/ลบสินค้าและหมวดหมู่, อัปเดตสถานะ/เลขพัสดุ, บันทึกสต็อกสูญหาย
 */
import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import pg from 'pg';
import { db } from './prisma/db.js';

const app = express();
const PORT = process.env.PORT || 5000;
const CUSTOMER_PAYMENT_CONFIRM_TIMEOUT_SECONDS = 240;
const ADMIN_PAYMENT_REVIEW_TIMEOUT_DAYS = 35;
let qrExpirySweepRunning = false;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOADS_DIR = path.resolve(__dirname, '../uploads');
const SLIPS_DIR = path.resolve(UPLOADS_DIR, 'slips');

// เชื่อมต่อ PostgreSQL โดยตรงผ่าน pg สำหรับ Transaction และคำสั่ง UPDATE/ALTER
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

const ALLOWED_ORDER_STATUSES = ['PENDING', 'PAID', 'SHIPPED', 'LOST', 'CANCELLED'];
const ALLOWED_SIZES = new Set(['S', 'M', 'L', 'XL', '2XL',
  '28', '30', '32', '34', '36',
  'EU 36', 'EU 37', 'EU 38', 'EU 39', 'EU 40',
  'EU 41', 'EU 42', 'EU 43', 'EU 44', 'EU 45',
  'FREE',]);

interface AdminPayload {
  role: string;
  username: string;
}

interface AdminRequest extends Request {
  admin?: AdminPayload;
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const getParam = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value)?.trim() ?? '';

const getPgCode = (error: unknown): string | undefined => {
  if (error && typeof error === 'object' && 'code' in error) {
    return typeof error.code === 'string' ? error.code : undefined;
  }
  return undefined;
};

const getErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

app.use(cors());
app.use(express.json({ limit: '6mb' }));
// ไม่เปิด static /uploads ออกสู่สาธารณะ และเก็บสลิปในฐานข้อมูลโดยตรง (ไม่ใช้ multer / โฟลเดอร์)

// เทียบข้อความแบบ Constant-Time (กัน Timing Attack และเลี่ยง error กรณีความยาวไม่เท่ากัน)
const safeEqual = (a: string, b: string) => {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
};

// ลบขีด/ช่องว่างออกจากเบอร์โทรเพื่อให้เทียบกันได้แม่นยำ
const normalizePhone = (phone: unknown) => String(phone ?? '').replace(/\D/g, '');

// ปิดบังชื่อบางส่วนก่อนแสดงในหน้าเช็กสถานะสาธารณะ (รองรับสระ/วรรณยุกต์ภาษาไทย)
const maskName = (name: string) => {
  const trimmed = String(name || '').trim();
  if (!trimmed) return '-';
  const SegmenterCtor = (
    Intl as unknown as {
      Segmenter?: new (
        locale: string,
        opts: { granularity: string }
      ) => { segment: (s: string) => Iterable<{ segment: string }> };
    }
  ).Segmenter;

  return trimmed
    .split(/\s+/)
    .map((part) => {
      const chars = SegmenterCtor
        ? Array.from(new SegmenterCtor('th', { granularity: 'grapheme' }).segment(part), (s) => s.segment)
        : Array.from(part);
      if (chars.length <= 1) return chars[0] || '*';
      if (chars.length === 2) return `${chars[0]}*`;
      return `${chars[0]}${'*'.repeat(Math.min(chars.length - 2, 4))}${chars[chars.length - 1]}`;
    })
    .join(' ');
};

// เพิ่มคอลัมน์เก็บสลิป, token และเลขพัสดุอัตโนมัติหากยังไม่มีในตาราง "Order"
const ensureOrderColumns = async () => {
  await pool.query(`ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS shipped_at TIMESTAMPTZ`);
  await pool.query(`ALTER TABLE "OrderItem" ADD COLUMN IF NOT EXISTS size VARCHAR(10) DEFAULT NULL`);
  await pool.query(`ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS slip_url TEXT`);
  await pool.query(`ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS slip_uploaded_at TIMESTAMPTZ`);
  await pool.query(`ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS payment_token TEXT`);
  await pool.query(`ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS payment_expires_at TIMESTAMPTZ`);
  await pool.query(`ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS customer_confirmed_at TIMESTAMPTZ`);
  await pool.query(`ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS cancel_reason TEXT`);
  await pool.query(`ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS loss_reason TEXT`);
  await pool.query(`ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS shipping_carrier TEXT`);
  await pool.query(`ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS tracking_number TEXT`);
  // ปิดการขายสินค้าแบบ Full Set (LAYERED SET) โดยซ่อนจากหน้าร้าน แต่ยังคงข้อมูลอ้างอิงในออเดอร์เก่าไว้
  await pool.query(`ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE`);
  await pool.query(
    `UPDATE "Product" SET is_active = FALSE WHERE name ILIKE '%LAYERED SET%' AND is_active = TRUE`
  );
  await pool.query(`
    CREATE TABLE IF NOT EXISTS "InventoryLoss" (
      id SERIAL PRIMARY KEY,
      product_id INTEGER NOT NULL,
      product_name TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      reason TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS "InventoryLoss_created_at_idx"
    ON "InventoryLoss" (created_at DESC)
  `);
};

const ensureDefaultCategories = async () => {
  for (const name of ['Shoes', 'Jacket', 'Bodysuit']) {
    await pool.query(
      `INSERT INTO "Category" (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
      [name]
    );
  }
};

// รวมจำนวนรายการสินค้าที่มี product_id ซ้ำกัน และเรียงลำดับเพื่อให้ล็อกแถวเป็นลำดับเดียวกันเสมอ (กัน deadlock)
const aggregateOrderItems = (rows: Array<{ product_id: string | number; quantity: string | number }>) => {
  const map = new Map<string, { product_id: string | number; quantity: number }>();
  for (const row of rows) {
    const key = String(row.product_id);
    const qty = Number(row.quantity);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    const prev = map.get(key);
    if (prev) {
      prev.quantity += qty;
    } else {
      map.set(key, { product_id: row.product_id, quantity: qty });
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    String(a.product_id).localeCompare(String(b.product_id))
  );
};

const cancelExpiredQrOrder = async (orderId: string | number) => {
  const client = await pool.connect();
  let hasBegun = false;

  try {
    await client.query('BEGIN');
    hasBegun = true;

    const orderResult = await client.query(
      `SELECT id, payment_method, status, slip_url, customer_confirmed_at,
              payment_expires_at IS NOT NULL AND payment_expires_at <= NOW() AS expired
       FROM "Order"
       WHERE id = $1
       FOR UPDATE`,
      [orderId]
    );
    const order = orderResult.rows[0];
    if (
      !order ||
      order.payment_method !== 'QR' ||
      order.status !== 'PENDING' ||
      order.slip_url ||
      order.expired !== true
    ) {
      await client.query('ROLLBACK');
      hasBegun = false;
      return { cancelled: false, reason: null };
    }

    const reason = order.customer_confirmed_at
      ? `Admin ไม่ได้ตรวจสอบการชำระเงินภายใน ${ADMIN_PAYMENT_REVIEW_TIMEOUT_DAYS} วัน`
      : 'ลูกค้าไม่ได้กดยืนยันการชำระเงินก่อนหมดเวลา QR';
    const itemsResult = await client.query(
      `SELECT product_id, quantity FROM "OrderItem" WHERE order_id = $1`,
      [order.id]
    );
    const aggregatedItems = aggregateOrderItems(itemsResult.rows);
    for (const item of aggregatedItems) {
      await client.query(
        `UPDATE "Product" SET stock_quantity = stock_quantity + $1 WHERE id = $2`,
        [item.quantity, item.product_id]
      );
    }

    const cancelled = await client.query(
      `UPDATE "Order"
       SET status = 'CANCELLED', cancel_reason = $2
       WHERE id = $1
         AND payment_method = 'QR'
         AND status = 'PENDING'
         AND slip_url IS NULL
         AND payment_expires_at <= NOW()
       RETURNING id`,
      [order.id, reason]
    );
    if ((cancelled.rowCount ?? 0) !== 1) {
      throw new Error(`ไม่สามารถยกเลิกคำสั่งซื้อ QR ที่หมดเวลาได้ (order #${order.id})`);
    }

    await client.query('COMMIT');
    hasBegun = false;
    return { cancelled: true, reason };
  } catch (error) {
    if (hasBegun) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error(`ROLLBACK QR ORDER EXPIRY ERROR (order #${orderId}):`, rollbackError);
      }
    }
    throw error;
  } finally {
    client.release();
  }
};

const cancelExpiredQrOrders = async () => {
  const expiredOrders = await pool.query(
    `SELECT id
     FROM "Order"
     WHERE payment_method = 'QR'
       AND status = 'PENDING'
       AND slip_url IS NULL
       AND payment_expires_at <= NOW()
     ORDER BY payment_expires_at
     LIMIT 100`
  );

  for (const order of expiredOrders.rows) {
    await cancelExpiredQrOrder(order.id);
  }
};

const runQrExpirySweep = async () => {
  if (qrExpirySweepRunning) return;
  qrExpirySweepRunning = true;
  try {
    await cancelExpiredQrOrders();
  } catch (error) {
    console.error('QR ORDER EXPIRY ERROR:', error);
  } finally {
    qrExpirySweepRunning = false;
  }
};

// Middleware ตรวจสิทธิ์ Admin จาก JWT Token
const requireAdmin = (req: AdminRequest, res: Response, next: NextFunction) => {
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    return res.status(500).json({ message: 'ยังไม่ได้ตั้งค่า JWT_SECRET ใน backend/.env' });
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'กรุณาเข้าสู่ระบบแอดมินก่อน' });
  }

  const token = authHeader.slice(7).trim();
  try {
    const decoded = jwt.verify(token, jwtSecret) as Partial<AdminPayload>;
    if (decoded.role !== 'admin' || !decoded.username) {
      return res.status(403).json({ message: 'ไม่มีสิทธิ์เข้าถึงส่วนนี้' });
    }
    req.admin = { role: decoded.role, username: decoded.username };
    next();
  } catch {
    return res.status(401).json({ message: 'เซสชันหมดอายุหรือไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่' });
  }
};

// ===================== PUBLIC ROUTES (ลูกค้าเข้าถึงได้) =====================

// 1. เช็กสถานะเซิร์ฟเวอร์และฐานข้อมูล
app.get('/api/health', async (_req: Request, res: Response) => {
  try {
    const categories = await db.orm.public.Category.all();
    res.json({
      status: 'ok',
      message: 'API is running',
      categoriesCount: categories.length,
    });
  } catch {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// 2. ดึงหมวดหมู่สินค้าทั้งหมด
app.get('/api/categories', async (_req: Request, res: Response) => {
  try {
    const categories = await db.orm.public.Category.all();
    res.json(categories);
  } catch {
    res.status(500).json({ message: 'ดึงข้อมูลหมวดหมู่ไม่สำเร็จ' });
  }
});

app.post('/api/categories', requireAdmin, async (req: AdminRequest, res: Response) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name || name.length > 50) {
    return res.status(400).json({ message: 'ชื่อหมวดหมู่ต้องมี 1-50 ตัวอักษร' });
  }

  try {
    const result = await pool.query(
      `INSERT INTO "Category" (name)
       VALUES ($1)
       ON CONFLICT (name) DO NOTHING
       RETURNING id, name`,
      [name]
    );
    if (result.rows.length === 0) {
      return res.status(409).json({ message: `มีหมวดหมู่ "${name}" อยู่แล้ว` });
    }
    return res.status(201).json({ message: 'เพิ่มหมวดหมู่สำเร็จ', category: result.rows[0] });
  } catch (error: unknown) {
    console.error('CREATE CATEGORY ERROR:', error);
    return res.status(500).json({ message: 'เพิ่มหมวดหมู่ไม่สำเร็จ กรุณาลองใหม่' });
  }
});

// 3. ดึงสินค้าทั้งหมด (เฉพาะที่เปิดขายอยู่)
app.get('/api/products', async (_req: Request, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT id, category_id, name, description, price, stock_quantity, image_url, created_at
       FROM "Product"
       WHERE is_active = TRUE
       ORDER BY id ASC`
    );
    res.json(result.rows);
  } catch {
    res.status(500).json({ message: 'ดึงข้อมูลสินค้าไม่สำเร็จ' });
  }
});

// 4. สร้างคำสั่งซื้อใหม่ + ตัดสต็อกแบบ Atomic ภายใต้ Transaction (BEGIN/COMMIT/ROLLBACK)
app.post('/api/orders', async (req: Request, res: Response) => {
  const body = req.body || {};
  const customerName = typeof body.customer_name === 'string' ? body.customer_name.trim() : '';
  const customerPhone = typeof body.customer_phone === 'string' ? body.customer_phone.trim() : '';
  const shippingAddress = typeof body.shipping_address === 'string' ? body.shipping_address.trim() : '';
  const method = body.payment_method === 'QR' ? 'QR' : 'COD';
  const rawItems: unknown = body.items;

  if (!customerName || !customerPhone || !shippingAddress || !Array.isArray(rawItems) || rawItems.length === 0) {
    return res.status(400).json({ message: 'กรุณากรอกข้อมูลให้ครบและมีสินค้าในตะกร้า' });
  }

    // รวมรายการซ้ำตาม product_id + size (ซื้อรุ่นเดียวกันคนละไซส์จะแยกเป็นคนละบรรทัด)
  const mergedMap = new Map<string, { product_id: string | number; quantity: number; size: string | null }>();
  for (const rawItem of rawItems) {
    if (!rawItem || typeof rawItem !== 'object') {
      return res.status(400).json({ message: 'ข้อมูลสินค้าในตะกร้าไม่ถูกต้อง' });
    }
    const item = rawItem as { product_id?: string | number; quantity?: unknown; size?: unknown };
    if (item.product_id === undefined || item.product_id === null || item.product_id === '') {
      return res.status(400).json({ message: 'ไม่พบรหัสสินค้าในตะกร้า' });
    }
    const qty = Number(item.quantity);
    if (!Number.isInteger(qty) || qty <= 0) {
      return res.status(400).json({ message: 'จำนวนสินค้าไม่ถูกต้อง' });
    }

    if (item.size !== undefined && item.size !== null && typeof item.size !== 'string') {
      return res.status(400).json({ message: 'รูปแบบไซส์ไม่ถูกต้อง' });
    }
    const rawSize = typeof item.size === 'string' ? item.size.trim().toUpperCase() : '';
    if (rawSize && !ALLOWED_SIZES.has(rawSize)) {
      return res.status(400).json({ message: `ไซส์ "${rawSize}" ไม่ถูกต้อง (รองรับ S, M, L, XL)` });
    }
    const size: string | null = rawSize || null;

    const productIdKey = String(item.product_id).trim();
    const key = `${productIdKey}:${size ?? ''}`;
    const existing = mergedMap.get(key);
    if (existing) {
      existing.quantity += qty;
    } else {
      mergedMap.set(key, { product_id: item.product_id, quantity: qty, size });
    }
  }

  const requestedItems = Array.from(mergedMap.values());

  // รวมจำนวนที่ต้องตัดสต็อกต่อ 1 product_id (เช่น M=2 + L=1 -> ต้องมีสต็อกรวม >= 3)
  const totalQtyByProduct = new Map<string, { product_id: string | number; quantity: number }>();
  for (const item of requestedItems) {
    const pKey = String(item.product_id).trim();
    const prev = totalQtyByProduct.get(pKey);
    if (prev) {
      prev.quantity += item.quantity;
    } else {
      totalQtyByProduct.set(pKey, { product_id: item.product_id, quantity: item.quantity });
    }
  }

  // เรียงลำดับ product_id ก่อนล็อกแถวเพื่อกัน Deadlock
  const uniqueProducts = Array.from(totalQtyByProduct.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  );

  const client = await pool.connect();
  let hasBegun = false;

  try {
    await client.query('BEGIN');
    hasBegun = true;

    const productCache = new Map<string, { id: string | number; name: string; price: number }>();
    for (const [pKey, reqProd] of uniqueProducts) {
      const productRes = await client.query(
        `SELECT id, name, price, stock_quantity FROM "Product" WHERE id = $1 FOR UPDATE`,
        [reqProd.product_id]
      );

      if (productRes.rows.length === 0) {
        throw new HttpError(404, `ไม่พบสินค้า ID: ${reqProd.product_id}`);
      }

      const product = productRes.rows[0];
      const currentStock = Number(product.stock_quantity);
      if (currentStock < reqProd.quantity) {
        throw new HttpError(
          400,
          `สินค้า "${product.name}" มีสต็อกไม่เพียงพอ (เหลือ ${currentStock} ชิ้น, ต้องการรวม ${reqProd.quantity} ชิ้น)`
        );
      }

      const unitPrice = Number(product.price);
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        throw new HttpError(500, `ราคาสินค้า "${product.name}" ในระบบไม่ถูกต้อง`);
      }

      productCache.set(pKey, { id: product.id, name: product.name, price: unitPrice });
    }

    let totalPrice = 0;
    const verifiedItems: Array<{
      product_id: string | number;
      product_name: string;
      quantity: number;
      price: number;
      discount: number;
      total: number;
      size: string | null;
    }> = [];

    for (const item of requestedItems) {
      const product = productCache.get(String(item.product_id).trim())!;
      const discount = 0;
      const itemTotal = Math.round((product.price * item.quantity - discount) * 100) / 100;
      totalPrice = Math.round((totalPrice + itemTotal) * 100) / 100;

      verifiedItems.push({
        product_id: product.id,
        product_name: product.name,
        quantity: item.quantity,
        price: product.price,
        discount,
        total: itemTotal,
        size: item.size,
      });
    }

    let paymentToken: string | null = null;
    if (method === 'QR') {
      paymentToken = crypto.randomBytes(24).toString('hex');
    }

    const orderRes = await client.query(
      `INSERT INTO "Order" (
         customer_name, customer_phone, shipping_address, payment_method, total_price,
         status, payment_token, payment_expires_at
       )
       VALUES (
         $1, $2, $3, $4, $5, 'PENDING', $6,
         CASE WHEN $4 = 'QR' THEN NOW() + ($7::integer * INTERVAL '1 second') ELSE NULL END
       )
       RETURNING id, customer_name, customer_phone, shipping_address, payment_method,
                 total_price, status, created_at, payment_expires_at`,
      [customerName, customerPhone, shippingAddress, method, totalPrice, paymentToken, CUSTOMER_PAYMENT_CONFIRM_TIMEOUT_SECONDS]
    );
    const newOrder = orderRes.rows[0];

    // ตัดสต็อกรวมต่อ 1 product_id
    for (const [pKey, reqProd] of uniqueProducts) {
      const product = productCache.get(pKey)!;
      const stockRes = await client.query(
        `UPDATE "Product"
         SET stock_quantity = stock_quantity - $1
         WHERE id = $2 AND stock_quantity >= $1
         RETURNING stock_quantity`,
        [reqProd.quantity, product.id]
      );
      if ((stockRes.rowCount ?? 0) === 0) {
        throw new HttpError(400, `สินค้า "${product.name}" มีสต็อกไม่เพียงพอ`);
      }
    }

    // บันทึกแต่ละรายการ (แยกบรรทัดตามไซส์) ลง "OrderItem"
    for (const vItem of verifiedItems) {
      await client.query(
        `INSERT INTO "OrderItem" (order_id, product_id, product_name, price, quantity, discount, total, size)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          newOrder.id,
          vItem.product_id,
          vItem.product_name,
          vItem.price,
          vItem.quantity,
          vItem.discount,
          vItem.total,
          vItem.size,
        ]
      );
    }


    await client.query('COMMIT');

    if (method === 'QR' && paymentToken) {
      return res.status(201).json({
        message: 'สร้างคำสั่งซื้อสำเร็จ กรุณาสแกน QR และยืนยันการชำระเงินภายใน 240 วินาที',
        order: newOrder,
        payment: {
          method: 'QR',
          payment_token: paymentToken,
          amount: totalPrice,
          expires_at: newOrder.payment_expires_at,
        },
      });
    }

    return res.status(201).json({
      message: 'สั่งซื้อสำเร็จ!',
      order: newOrder,
    });
  } catch (error: unknown) {
    if (hasBegun) {
      await client.query('ROLLBACK').catch(() => {});
    }
    if (error instanceof HttpError) {
      return res.status(error.status).json({ message: error.message });
    }
    const code = getPgCode(error);
    if (code === '22P02' || code === '22003') {
      return res.status(400).json({ message: 'รูปแบบข้อมูลสินค้าไม่ถูกต้อง' });
    }
    console.error('ORDER ERROR:', error);
    return res.status(500).json({
      message: `เกิดข้อผิดพลาดในการบันทึกคำสั่งซื้อ: ${getErrorMessage(error)}`,
    });
  } finally {
    client.release();
  }
});

// 4.1 เช็กสถานะคำสั่งซื้อฝั่งลูกค้า (ใช้ POST เพื่อไม่ให้เบอร์โทรโผล่ใน URL)
app.post('/api/orders/track', async (req: Request, res: Response) => {
  try {
    const { order_id, phone } = req.body || {};
    const cleanOrderId = String(order_id ?? '').trim().replace(/^#/, '').trim();
    const cleanPhone = normalizePhone(phone);

    if (!/^\d+$/.test(cleanOrderId)) {
      return res.status(400).json({ message: 'กรุณากรอกเลขที่คำสั่งซื้อเป็นตัวเลข เช่น 2 หรือ #2' });
    }
    if (cleanPhone.length < 9) {
      return res.status(400).json({ message: 'กรุณากรอกเบอร์โทรศัพท์ที่ใช้สั่งซื้อให้ครบถ้วน' });
    }

    let orderResult = await pool.query(
      `SELECT id, customer_name, customer_phone, payment_method, total_price, status,
              created_at, slip_url, slip_uploaded_at, shipping_carrier, tracking_number,
              shipped_at, payment_expires_at, customer_confirmed_at, cancel_reason, loss_reason,
              payment_expires_at IS NOT NULL AND payment_expires_at <= NOW() AS payment_expired
       FROM "Order"
       WHERE id = $1`,
      [cleanOrderId]
    );

    if (orderResult.rows.length === 0) {
      return res.status(404).json({ message: 'ไม่พบคำสั่งซื้อที่ตรงกับเลขที่ออเดอร์และเบอร์โทรศัพท์นี้' });
    }

    let order = orderResult.rows[0];
    const orderPhone = normalizePhone(order.customer_phone);

    if (!orderPhone || !safeEqual(cleanPhone, orderPhone)) {
      return res.status(404).json({ message: 'ไม่พบคำสั่งซื้อที่ตรงกับเลขที่ออเดอร์และเบอร์โทรศัพท์นี้' });
    }

    if (
      order.payment_method === 'QR' &&
      order.status === 'PENDING' &&
      !order.slip_url &&
      order.payment_expired
    ) {
      await cancelExpiredQrOrder(order.id);
      orderResult = await pool.query(
        `SELECT id, customer_name, customer_phone, payment_method, total_price, status,
                created_at, slip_url, slip_uploaded_at, shipping_carrier, tracking_number,
                shipped_at, payment_expires_at, customer_confirmed_at, cancel_reason, loss_reason
         FROM "Order"
         WHERE id = $1`,
        [cleanOrderId]
      );
      order = orderResult.rows[0];
    }

    const [allItems, allProducts] = await Promise.all([
      db.orm.public.OrderItem.all(),
      db.orm.public.Product.all(),
    ]);

    const productMap = new Map<string, { image_url?: string | null; name?: string }>();
    for (const p of allProducts) {
      productMap.set(String(p.id), p);
    }

    const items = allItems
      .filter((item) => String(item.order_id) === String(order.id))
      .map((item) => {
        const product = productMap.get(String(item.product_id));
        const price = Number(item.price);
        const quantity = Number(item.quantity);
        const discount = Number(item.discount ?? 0);
        const total =
          item.total !== undefined && item.total !== null
            ? Number(item.total)
            : price * quantity - discount;

        return {
          id: item.id,
          product_name: item.product_name || product?.name || `สินค้า (#${item.product_id})`,
          product_image: product?.image_url || '',
          quantity,
          price,
          total,
          size: item.size || null,
        };
      });

    // ไม่ส่งที่อยู่จัดส่งเต็ม, เบอร์โทร, token หรือ URL สลิปกลับออกหน้าเว็บสาธารณะ
    return res.json({
      order: {
        id: order.id,
        customer_name_masked: maskName(order.customer_name),
        payment_method: order.payment_method,
        total_price: Number(order.total_price),
        status: order.status,
        created_at: order.created_at,
        has_slip: Boolean(order.slip_url),
        slip_uploaded_at: order.slip_uploaded_at || null,
        payment_expires_at: order.payment_expires_at || null,
        customer_confirmed_at: order.customer_confirmed_at || null,
        cancel_reason: order.cancel_reason || null,
        loss_reason: order.loss_reason || null,
        shipping_carrier: order.shipping_carrier || null,
        tracking_number: order.tracking_number || null,
        shipped_at: order.shipped_at || null,
        items,
      },
    });
  } catch (error: unknown) {
    console.error('TRACK ORDER ERROR:', error);
    const code = getPgCode(error);
    if (code === '22P02' || code === '22003') {
      return res.status(400).json({ message: 'รูปแบบเลขที่คำสั่งซื้อไม่ถูกต้อง' });
    }
    return res.status(500).json({ message: 'ตรวจสอบสถานะคำสั่งซื้อไม่สำเร็จ กรุณาลองใหม่' });
  }
});

// 4.2 ลูกค้าแนบสลิป (Base64 เก็บใน DB โดยไม่ใช้ multer) และยืนยันชำระเงิน
app.post('/api/orders/:id/confirm-payment', async (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const headerToken = req.headers['x-payment-token'];
  const token =
    typeof headerToken === 'string'
      ? headerToken.trim()
      : typeof req.body?.payment_token === 'string'
        ? req.body.payment_token.trim()
        : '';
  if (!token) {
    return res.status(401).json({ message: 'ไม่พบสิทธิ์ยืนยันการชำระเงินสำหรับออเดอร์นี้' });
  }

  const rawSlipData = typeof req.body?.slip_data === 'string' ? req.body.slip_data.trim() : '';
  if (!rawSlipData) {
    return res.status(400).json({ message: 'กรุณาแนบรูปสลิปการโอนเงินก่อนกดยืนยัน' });
  }
  const slipMatch = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(rawSlipData);
  if (!slipMatch) {
    return res.status(400).json({ message: 'รองรับเฉพาะไฟล์รูปภาพสลิป (.jpg, .png, .webp) เท่านั้น' });
  }
  if (rawSlipData.length > 5_500_000) {
    return res.status(400).json({ message: 'ขนาดไฟล์สลิปใหญ่เกินไป กรุณาเลือกรูปที่ขนาดไม่เกิน 4MB' });
  }

  const client = await pool.connect();
  let hasBegun = false;
  try {
    await client.query('BEGIN');
    hasBegun = true;
    const result = await client.query(
      `SELECT id, payment_method, status, payment_token, slip_url,
              customer_confirmed_at, payment_expires_at
       FROM "Order"
       WHERE id = $1
       FOR UPDATE`,
      [id]
    );
    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      hasBegun = false;
      return res.status(404).json({ message: 'ไม่พบคำสั่งซื้อ' });
    }

    const order = result.rows[0];
    if (order.payment_method !== 'QR') {
      await client.query('ROLLBACK');
      hasBegun = false;
      return res.status(400).json({ message: 'คำสั่งซื้อนี้ไม่ได้ชำระผ่าน QR PromptPay' });
    }
    if (!order.payment_token || !safeEqual(token, String(order.payment_token))) {
      await client.query('ROLLBACK');
      hasBegun = false;
      return res.status(403).json({ message: 'สิทธิ์ยืนยันการชำระเงินไม่ถูกต้อง' });
    }
    if (order.status !== 'PENDING') {
      await client.query('ROLLBACK');
      hasBegun = false;
      return res.status(409).json({ message: `ออเดอร์นี้ไม่อยู่ระหว่างรอยืนยัน (${order.status})` });
    }
    if (order.slip_url) {
      await client.query('ROLLBACK');
      hasBegun = false;
      return res.status(409).json({ message: 'ออเดอร์นี้มีข้อมูลสลิปเดิมแล้ว กรุณารอ Admin ตรวจสอบ' });
    }
    if (
      order.payment_expires_at &&
      new Date(order.payment_expires_at).getTime() <= Date.now()
    ) {
      await client.query('ROLLBACK');
      hasBegun = false;
      const cancellation = await cancelExpiredQrOrder(order.id);
      return res.status(410).json({
        message: cancellation.reason || 'หมดเวลายืนยันและออเดอร์ถูกยกเลิกแล้ว',
        cancel_reason: cancellation.reason,
      });
    }
    if (order.customer_confirmed_at) {
      await client.query('COMMIT');
      hasBegun = false;
      return res.json({
        message: 'ยืนยันแล้ว กำลังรอ Admin ตรวจสอบ',
        customer_confirmed_at: order.customer_confirmed_at,
        expires_at: order.payment_expires_at,
      });
    }

    const confirmed = await client.query(
      `UPDATE "Order"
       SET customer_confirmed_at = NOW(),
           slip_url = $3,
           slip_uploaded_at = NOW(),
           payment_expires_at = NOW() + ($2::integer * INTERVAL '1 day')
       WHERE id = $1
         AND status = 'PENDING'
         AND customer_confirmed_at IS NULL
       RETURNING customer_confirmed_at, slip_uploaded_at, payment_expires_at`,
      [order.id, ADMIN_PAYMENT_REVIEW_TIMEOUT_DAYS, rawSlipData]
    );
    if ((confirmed.rowCount ?? 0) !== 1) {
      throw new Error(`ไม่สามารถบันทึกการยืนยันชำระเงินของออเดอร์ #${id} ได้`);
    }

    await client.query('COMMIT');
    hasBegun = false;
    return res.json({
      message: `แนบสลิปและยืนยันแล้ว กำลังรอ Admin ตรวจสอบภายใน ${ADMIN_PAYMENT_REVIEW_TIMEOUT_DAYS} วัน`,
      customer_confirmed_at: confirmed.rows[0].customer_confirmed_at,
      slip_uploaded_at: confirmed.rows[0].slip_uploaded_at,
      expires_at: confirmed.rows[0].payment_expires_at,
    });
  } catch (error: unknown) {
    if (hasBegun) {
      await client.query('ROLLBACK').catch(() => {});
    }
    const code = getPgCode(error);
    if (code === '22P02' || code === '22003') {
      return res.status(400).json({ message: 'รูปแบบรหัสคำสั่งซื้อไม่ถูกต้อง' });
    }
    console.error('CONFIRM QR PAYMENT ERROR:', error);
    return res.status(500).json({ message: 'ยืนยันการชำระเงินไม่สำเร็จ กรุณาลองใหม่' });
  } finally {
    client.release();
  }
});

// 5. ล็อกอิน Admin เพื่อรับ JWT Token
app.post('/api/admin/login', (req: Request, res: Response) => {
  const { username, password } = req.body || {};

  if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
    return res.status(400).json({ message: 'กรุณากรอกชื่อผู้ใช้และรหัสผ่านให้ครบ' });
  }

  const adminUser = process.env.ADMIN_USERNAME;
  const adminPass = process.env.ADMIN_PASSWORD;
  const jwtSecret = process.env.JWT_SECRET;

  if (!adminUser || !adminPass || !jwtSecret) {
    return res.status(500).json({
      message: 'ยังไม่ได้ตั้งค่า ADMIN_USERNAME, ADMIN_PASSWORD หรือ JWT_SECRET ใน backend/.env',
    });
  }

  if (!safeEqual(username, adminUser) || !safeEqual(password, adminPass)) {
    return res.status(401).json({ message: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
  }

  const token = jwt.sign({ role: 'admin', username: adminUser }, jwtSecret, {
    expiresIn: '12h',
  });

  return res.json({
    message: 'เข้าสู่ระบบสำเร็จ',
    token,
    username: adminUser,
  });
});

// ===================== ADMIN ROUTES (ต้องมี JWT Token) =====================

// 6. เช็กว่า Token ที่เก็บไว้ในเบราว์เซอร์ยังใช้ได้อยู่ไหม
app.get('/api/admin/me', requireAdmin, (req: AdminRequest, res: Response) => {
  res.json({
    ok: true,
    username: req.admin?.username,
  });
});

// 7. Route ชั่วคราวสำหรับสร้างหมวดหมู่และสินค้าตัวอย่าง
app.post('/api/seed', requireAdmin, async (_req: Request, res: Response) => {
  try {
    let categories = await db.orm.public.Category.all();
    if (categories.length === 0) {
      await db.orm.public.Category.create({ name: 'T-Shirts' });
      await db.orm.public.Category.create({ name: 'Hoodies' });
      await db.orm.public.Category.create({ name: 'Pants' });
      await db.orm.public.Category.create({ name: 'Accessories' });
      categories = await db.orm.public.Category.all();
    }

    const existingProducts = await db.orm.public.Product.all();
    if (existingProducts.length === 0) {
      const tshirtCat = categories.find((c) => c.name === 'T-Shirts') || categories[0];
      const hoodieCat = categories.find((c) => c.name === 'Hoodies') || categories[0];
      const pantCat = categories.find((c) => c.name === 'Pants') || categories[0];

      await db.orm.public.Product.create({
        name: 'OVERSIZED HEAVY TEE - SHADOW BLACK',
        description: 'เสื้อยืดทรง Oversize ผ้า Cotton 100% หนานุ่ม สีดำด้านดุ ๆ',
        price: '590.00',
        stock_quantity: 25,
        category_id: tshirtCat.id,
        image_url: 'https://images.unsplash.com/photo-1583743814966-8936f5b7be1a?w=500&q=80',
      });

      await db.orm.public.Product.create({
        name: 'DISTRESSED ZIP HOODIE - PHANTOM',
        description: 'ฮู้ดดี้ซิปแต่งขาดสไตล์ Streetwear ทรง Boxy',
        price: '1490.00',
        stock_quantity: 12,
        category_id: hoodieCat.id,
        image_url: 'https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=500&q=80',
      });

      await db.orm.public.Product.create({
        name: 'CARGO PARACHUTE PANTS - STEALTH',
        description: 'กางเกงคาร์โก้ทรงพาราชูต ผ้าร่มกันละอองน้ำ มีเชือกรูดปลายขา',
        price: '1190.00',
        stock_quantity: 8,
        category_id: pantCat.id,
        image_url: 'https://images.unsplash.com/photo-1517438476312-10d79c077509?w=500&q=80',
      });

      await db.orm.public.Product.create({
        name: 'GRAPHIC ACID WASH TEE - NOIR',
        description: 'เสื้อยืดฟอกเฟดสีดำเทา ลายสกรีนสไตล์ Cyber Street',
        price: '690.00',
        stock_quantity: 15,
        category_id: tshirtCat.id,
        image_url: 'https://images.unsplash.com/photo-1576566588028-4147f3842f27?w=500&q=80',
      });
    }

    res.json({ message: 'เพิ่มข้อมูลสินค้าตัวอย่างสำเร็จ!' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'เกิดข้อผิดพลาดในการสร้างข้อมูลตัวอย่าง' });
  }
});

// 8. ดึงรายการคำสั่งซื้อทั้งหมด พร้อมรายการสินค้า รูป สลิป และเลขพัสดุ
app.get('/api/orders', requireAdmin, async (_req: Request, res: Response) => {
  try {
    const [orders, orderItems, products, extraRows] = await Promise.all([
      db.orm.public.Order.all(),
      db.orm.public.OrderItem.all(),
      db.orm.public.Product.all(),
      pool.query(
        `SELECT id,
                CASE WHEN slip_url IS NOT NULL AND slip_url <> '' THEN 'ATTACHED' ELSE NULL END AS slip_url,
                slip_uploaded_at, customer_confirmed_at, payment_expires_at,
                cancel_reason, loss_reason, shipping_carrier, tracking_number, shipped_at
         FROM "Order"`
      ),
    ]);

    const extraMap = new Map<
      string,
      {
        slip_url: string | null;
        slip_uploaded_at: string | null;
        customer_confirmed_at: string | null;
        payment_expires_at: string | null;
        cancel_reason: string | null;
        loss_reason: string | null;
        shipping_carrier: string | null;
        tracking_number: string | null;
        shipped_at: string | null;
      }
    >();
    for (const row of extraRows.rows) {
      extraMap.set(String(row.id), {
        slip_url: row.slip_url || null,
        slip_uploaded_at: row.slip_uploaded_at || null,
        customer_confirmed_at: row.customer_confirmed_at || null,
        payment_expires_at: row.payment_expires_at || null,
        cancel_reason: row.cancel_reason || null,
        loss_reason: row.loss_reason || null,
        shipping_carrier: row.shipping_carrier || null,
        tracking_number: row.tracking_number || null,
        shipped_at: row.shipped_at || null,
      });
    }

    const productMap = new Map<string, { name?: string; image_url?: string | null }>();

    for (const p of products) {
      productMap.set(String(p.id), p);
    }

    const itemsByOrder = new Map<string, Array<Record<string, unknown>>>();
    for (const item of orderItems) {
      const orderId = String(item.order_id);
      const product = productMap.get(String(item.product_id));
      const price = Number(item.price);
      const quantity = Number(item.quantity);
      const discount = Number(item.discount ?? 0);
      const total =
        item.total !== undefined && item.total !== null
          ? Number(item.total)
          : price * quantity - discount;

      const enrichedItem = {
        id: item.id,
        order_id: item.order_id,
        product_id: item.product_id,
        product_name: item.product_name || product?.name || `สินค้าถูกลบไปแล้ว (#${item.product_id})`,
        product_image: product?.image_url || '',
        quantity,
        price,
        discount,
        total,
        size: item.size || null,
      };

      if (!itemsByOrder.has(orderId)) {
        itemsByOrder.set(orderId, []);
      }
      itemsByOrder.get(orderId)!.push(enrichedItem);
    }

    const sortedOrders = [...orders].sort((a, b) => {
      if (a.created_at && b.created_at) {
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      }
      const diff = Number(b.id) - Number(a.id);
      return Number.isNaN(diff) ? 0 : diff;
    });

    const enrichedOrders = sortedOrders.map((order) => {
      const extra = extraMap.get(String(order.id));
      return {
        ...order,
        slip_url: extra?.slip_url || null,
        slip_uploaded_at: extra?.slip_uploaded_at || null,
        customer_confirmed_at: extra?.customer_confirmed_at || null,
        payment_expires_at: extra?.payment_expires_at || null,
        cancel_reason: extra?.cancel_reason || null,
        loss_reason: extra?.loss_reason || null,
        shipping_carrier: extra?.shipping_carrier || null,
        tracking_number: extra?.tracking_number || null,
        shipped_at: extra?.shipped_at || null,
        items: itemsByOrder.get(String(order.id)) || [],
      };
    });

    res.json(enrichedOrders);
  } catch (error: unknown) {
    console.error('GET ORDERS ERROR:', error);
    res.status(500).json({ message: `ดึงข้อมูลคำสั่งซื้อไม่สำเร็จ: ${getErrorMessage(error)}` });
  }
});

// 8.1 ดึงรูปสลิปของออเดอร์ (Admin เท่านั้น ป้องกันการเข้าถึงตรงจากภายนอก)
app.get('/api/orders/:id/slip', requireAdmin, async (req: Request, res: Response) => {
  try {
    const id = getParam(req.params.id);
    const orderRes = await pool.query(`SELECT slip_url FROM "Order" WHERE id = $1`, [id]);

    if (orderRes.rows.length === 0) {
      return res.status(404).json({ message: 'ไม่พบคำสั่งซื้อ' });
    }

    const slipUrl = orderRes.rows[0].slip_url;
    if (typeof slipUrl !== 'string' || !slipUrl) {
      return res.status(404).json({ message: 'คำสั่งซื้อนี้ยังไม่มีไฟล์สลิป' });
    }

    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    // รองรับสลิปที่เก็บในฐานข้อมูลแบบ Base64 Data URL (ไม่ใช้ multer/โฟลเดอร์)
    const dataUrlMatch = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(slipUrl);
    if (dataUrlMatch) {
      const mimeType = dataUrlMatch[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : dataUrlMatch[1].toLowerCase();
      const imgBuffer = Buffer.from(dataUrlMatch[2], 'base64');
      res.setHeader('Content-Type', mimeType);
      return res.send(imgBuffer);
    }

    if (!slipUrl.startsWith('/uploads/slips/')) {
      return res.status(404).json({ message: 'คำสั่งซื้อนี้ยังไม่มีไฟล์สลิป' });
    }

    const safeFileName = path.basename(slipUrl);
    const resolvedPath = path.resolve(SLIPS_DIR, safeFileName);
    if (!resolvedPath.startsWith(SLIPS_DIR + path.sep)) {
      return res.status(400).json({ message: 'เส้นทางไฟล์สลิปไม่ถูกต้อง' });
    }

    try {
      await fs.promises.access(resolvedPath, fs.constants.R_OK);
    } catch {
      return res.status(404).json({ message: 'ไม่พบไฟล์สลิปในเซิร์ฟเวอร์' });
    }

    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(resolvedPath);
  } catch (error: unknown) {
    const code = getPgCode(error);
    if (code === '22P02' || code === '22003') {
      return res.status(400).json({ message: 'รูปแบบรหัสคำสั่งซื้อไม่ถูกต้อง' });
    }
    console.error('GET SLIP ERROR:', error);
    return res.status(500).json({ message: 'ไม่สามารถโหลดรูปสลิปได้' });
  }
});

// 9. เพิ่มสินค้าใหม่
app.post('/api/products', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { name, description, price, stock_quantity, category_id, image_url } = req.body || {};
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const numPrice = Number(price);
    const numStock = stock_quantity === '' || stock_quantity === undefined ? 0 : Number(stock_quantity);

    if (!cleanName || price === undefined || price === '' || !category_id) {
      return res.status(400).json({ message: 'กรุณากรอกชื่อสินค้า ราคา และเลือกหมวดหมู่' });
    }
    if (!Number.isFinite(numPrice) || numPrice < 0) {
      return res.status(400).json({ message: 'ราคาสินค้าต้องเป็นตัวเลขที่ไม่ติดลบ' });
    }
    if (!Number.isInteger(numStock) || numStock < 0) {
      return res.status(400).json({ message: 'จำนวนสต็อกต้องเป็นจำนวนเต็มที่ไม่ติดลบ' });
    }

    const newProduct = await db.orm.public.Product.create({
      name: cleanName,
      description: typeof description === 'string' ? description.trim() : '',
      price: numPrice.toFixed(2),
      stock_quantity: numStock,
      category_id,
      image_url: typeof image_url === 'string' ? image_url.trim() : '',
    });

    return res.status(201).json({ message: 'เพิ่มสินค้าสำเร็จ!', product: newProduct });
  } catch (error: unknown) {
    console.error('CREATE PRODUCT ERROR:', error);
    return res.status(500).json({ message: `เพิ่มสินค้าไม่สำเร็จ: ${getErrorMessage(error)}` });
  }
});

// 10. ลบสินค้า
app.delete('/api/products/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const id = getParam(req.params.id);
    const deleted = await pool.query(`DELETE FROM "Product" WHERE id = $1 RETURNING id`, [id]);

    if ((deleted.rowCount ?? 0) === 0) {
      return res.status(404).json({ message: 'ไม่พบสินค้าที่ต้องการลบ' });
    }

    return res.json({ message: 'ลบสินค้าสำเร็จ!' });
  } catch (error: unknown) {
    const code = getPgCode(error);
    if (code === '23503') {
      return res.status(409).json({ message: 'ไม่สามารถลบสินค้านี้ได้ เนื่องจากมีคำสั่งซื้อผูกอยู่' });
    }
    if (code === '22P02' || code === '22003') {
      return res.status(400).json({ message: 'รูปแบบรหัสสินค้าไม่ถูกต้อง' });
    }
    console.error('DELETE PRODUCT ERROR:', error);
    return res.status(500).json({ message: 'ลบสินค้าไม่สำเร็จ' });
  }
});

// 11. แก้ไขข้อมูลสินค้า
app.put('/api/products/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const id = getParam(req.params.id);
    const { name, description, price, stock_quantity, category_id, image_url } = req.body || {};

    let nextPrice: number | null = null;
    if (price !== undefined && price !== '') {
      nextPrice = Number(price);
      if (!Number.isFinite(nextPrice) || nextPrice < 0) {
        return res.status(400).json({ message: 'ราคาสินค้าต้องเป็นตัวเลขที่ไม่ติดลบ' });
      }
    }

    let nextStock: number | null = null;
    if (stock_quantity !== undefined && stock_quantity !== '') {
      nextStock = Number(stock_quantity);
      if (!Number.isInteger(nextStock) || nextStock < 0) {
        return res.status(400).json({ message: 'จำนวนสต็อกต้องเป็นจำนวนเต็มที่ไม่ติดลบ' });
      }
    }

    const result = await pool.query(
      `UPDATE "Product"
       SET name = COALESCE($1, name),
           description = COALESCE($2, description),
           price = COALESCE($3, price),
           stock_quantity = COALESCE($4, stock_quantity),
           category_id = COALESCE($5, category_id),
           image_url = COALESCE($6, image_url)
       WHERE id = $7
       RETURNING *`,
      [
        typeof name === 'string' && name.trim() ? name.trim() : null,
        typeof description === 'string' ? description : null,
        nextPrice,
        nextStock,
        category_id !== undefined && category_id !== '' ? category_id : null,
        typeof image_url === 'string' ? image_url.trim() : null,
        id,
      ]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'ไม่พบสินค้าที่ต้องการแก้ไข' });
    }

    return res.json({ message: 'อัปเดตสินค้าสำเร็จ!', product: result.rows[0] });
  } catch (error: unknown) {
    const code = getPgCode(error);
    if (code === '22P02' || code === '22003') {
      return res.status(400).json({ message: 'รูปแบบข้อมูลสินค้าไม่ถูกต้อง' });
    }
    console.error('UPDATE PRODUCT ERROR:', error);
    return res.status(500).json({ message: `แก้ไขสินค้าไม่สำเร็จ: ${getErrorMessage(error)}` });
  }
});

app.get('/api/admin/inventory/losses', requireAdmin, async (_req: Request, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT id, product_id, product_name, quantity, reason, created_by, created_at
       FROM "InventoryLoss"
       ORDER BY created_at DESC, id DESC
       LIMIT 200`
    );
    return res.json(result.rows);
  } catch (error: unknown) {
    console.error('GET INVENTORY LOSSES ERROR:', error);
    return res.status(500).json({ message: 'ดึงประวัติสินค้าสูญหายไม่สำเร็จ กรุณาลองใหม่' });
  }
});

app.post('/api/admin/inventory/losses', requireAdmin, async (req: AdminRequest, res: Response) => {
  const productId = Number(req.body?.product_id);
  const quantity = Number(req.body?.quantity);
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ message: 'กรุณาเลือกสินค้าให้ถูกต้อง' });
  }
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return res.status(400).json({ message: 'จำนวนสินค้าที่สูญหายต้องเป็นจำนวนเต็มมากกว่า 0' });
  }
  if (!reason || reason.length > 500) {
    return res.status(400).json({ message: 'กรุณาระบุสาเหตุไม่เกิน 500 ตัวอักษร' });
  }

  const client = await pool.connect();
  let hasBegun = false;
  try {
    await client.query('BEGIN');
    hasBegun = true;
    const productResult = await client.query(
      `SELECT id, name, stock_quantity FROM "Product" WHERE id = $1 FOR UPDATE`,
      [productId]
    );
    if (productResult.rows.length === 0) {
      throw new HttpError(404, 'ไม่พบสินค้าที่เลือก');
    }

    const product = productResult.rows[0];
    if (Number(product.stock_quantity) < quantity) {
      throw new HttpError(
        409,
        `บันทึกไม่ได้: สต็อก "${product.name}" เหลือ ${product.stock_quantity} ชิ้น แต่ระบุสูญหาย ${quantity} ชิ้น`
      );
    }

    await client.query(
      `UPDATE "Product" SET stock_quantity = stock_quantity - $1 WHERE id = $2`,
      [quantity, productId]
    );
    const lossResult = await client.query(
      `INSERT INTO "InventoryLoss" (product_id, product_name, quantity, reason, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, product_id, product_name, quantity, reason, created_by, created_at`,
      [productId, product.name, quantity, reason, req.admin?.username || 'ADMIN']
    );

    await client.query('COMMIT');
    hasBegun = false;
    return res.status(201).json({
      message: `บันทึกสินค้าสูญหาย ${quantity} ชิ้น และปรับสต็อกแล้ว`,
      loss: lossResult.rows[0],
      stock_quantity: Number(product.stock_quantity) - quantity,
    });
  } catch (error: unknown) {
    if (hasBegun) {
      await client.query('ROLLBACK').catch(() => {});
    }
    if (error instanceof HttpError) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error('CREATE INVENTORY LOSS ERROR:', error);
    return res.status(500).json({ message: 'บันทึกสินค้าสูญหายไม่สำเร็จ กรุณาลองใหม่' });
  } finally {
    client.release();
  }
});

// 13. ลบประวัติสินค้าสูญหาย (ทำงานภายใต้ Transaction เพื่อคืนสต็อกกลับเข้าคลังหากสินค้ายังอยู่ในระบบ)
app.delete('/api/admin/inventory/losses/:id', requireAdmin, async (req: Request, res: Response) => {
  const id = Number(getParam(req.params.id));
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ message: 'รหัสรายการสินค้าสูญหายไม่ถูกต้อง' });
  }

  const client = await pool.connect();
  let hasBegun = false;
  try {
    await client.query('BEGIN');
    hasBegun = true;

    const lossRes = await client.query(
      `SELECT id, product_id, product_name, quantity FROM "InventoryLoss" WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (lossRes.rows.length === 0) {
      throw new HttpError(404, 'ไม่พบรายการสินค้าสูญหายที่ต้องการลบ');
    }

    const loss = lossRes.rows[0];
    const restored = await client.query(
      `UPDATE "Product" SET stock_quantity = stock_quantity + $1 WHERE id = $2 RETURNING id`,
      [loss.quantity, loss.product_id]
    );
    await client.query(`DELETE FROM "InventoryLoss" WHERE id = $1`, [id]);

    await client.query('COMMIT');
    hasBegun = false;
    return res.json({
      message:
        (restored.rowCount ?? 0) > 0
          ? `ลบประวัติสินค้าสูญหายแล้ว และคืนสต็อก "${loss.product_name}" ${loss.quantity} ชิ้นกลับเข้าคลัง`
          : `ลบประวัติสินค้าสูญหาย "${loss.product_name}" แล้ว`,
      stock_restored: (restored.rowCount ?? 0) > 0 ? Number(loss.quantity) : 0,
    });
  } catch (error: unknown) {
    if (hasBegun) {
      await client.query('ROLLBACK').catch(() => {});
    }
    if (error instanceof HttpError) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error('DELETE INVENTORY LOSS ERROR:', error);
    return res.status(500).json({ message: 'ลบประวัติสินค้าสูญหายไม่สำเร็จ' });
  } finally {
    client.release();
  }
});

// 14. ลบคำสั่งซื้อ (ลบ OrderItem ก่อนลบ Order; คืนสต็อกเฉพาะออเดอร์ที่ยังไม่จัดส่งคือ PENDING/PAID)
app.delete('/api/orders/:id', requireAdmin, async (req: Request, res: Response) => {
  const id = Number(getParam(req.params.id));
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ message: 'รหัสคำสั่งซื้อไม่ถูกต้อง' });
  }

  const client = await pool.connect();
  let hasBegun = false;
  try {
    await client.query('BEGIN');
    hasBegun = true;

    const orderRes = await client.query(
      `SELECT id, status FROM "Order" WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (orderRes.rows.length === 0) {
      throw new HttpError(404, 'ไม่พบคำสั่งซื้อที่ต้องการลบ');
    }

    const order = orderRes.rows[0];
    let stockRestored = 0;
    if (order.status === 'PENDING' || order.status === 'PAID') {
      const itemsRes = await client.query(
        `SELECT product_id, quantity FROM "OrderItem" WHERE order_id = $1`,
        [id]
      );
      const aggregated = aggregateOrderItems(itemsRes.rows);
      for (const item of aggregated) {
        const upd = await client.query(
          `UPDATE "Product" SET stock_quantity = stock_quantity + $1 WHERE id = $2 RETURNING id`,
          [item.quantity, item.product_id]
        );
        if ((upd.rowCount ?? 0) > 0) {
          stockRestored += item.quantity;
        }
      }
    }

    await client.query(`DELETE FROM "OrderItem" WHERE order_id = $1`, [id]);
    await client.query(`DELETE FROM "Order" WHERE id = $1`, [id]);

    await client.query('COMMIT');
    hasBegun = false;
    return res.json({
      message:
        stockRestored > 0
          ? `ลบคำสั่งซื้อ #${id} แล้ว และคืนสต็อก ${stockRestored} ชิ้นกลับเข้าคลัง`
          : `ลบคำสั่งซื้อ #${id} เรียบร้อยแล้ว`,
      stock_restored: stockRestored,
    });
  } catch (error: unknown) {
    if (hasBegun) {
      await client.query('ROLLBACK').catch(() => {});
    }
    if (error instanceof HttpError) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error('DELETE ORDER ERROR:', error);
    return res.status(500).json({ message: 'ลบคำสั่งซื้อไม่สำเร็จ' });
  } finally {
    client.release();
  }
});

// 12. อัปเดตสถานะคำสั่งซื้อ + คืน/ตัดสต็อกอัตโนมัติภายใต้ Transaction
app.put('/api/orders/:id', requireAdmin, async (req: AdminRequest, res: Response) => {
  const id = getParam(req.params.id);
  const { status, shipping_carrier, tracking_number } = req.body || {};
  const submittedCancelReason =
    typeof req.body?.cancel_reason === 'string' ? req.body.cancel_reason.trim().slice(0, 500) : '';
  const submittedLossReason =
    typeof req.body?.loss_reason === 'string' ? req.body.loss_reason.trim().slice(0, 500) : '';

  const client = await pool.connect();
  let hasBegun = false;

  try {
    await client.query('BEGIN');
    hasBegun = true;

    const existingRes = await client.query(
      `SELECT id, payment_method, status, slip_url, customer_confirmed_at,
              payment_expires_at,
              payment_expires_at IS NOT NULL AND payment_expires_at <= NOW() AS payment_expired,
              cancel_reason, loss_reason, shipped_at, shipping_carrier, tracking_number
       FROM "Order"
       WHERE id = $1
       FOR UPDATE`,
      [id]
    );

    if (existingRes.rows.length === 0) {
      throw new HttpError(404, 'ไม่พบคำสั่งซื้อ');
    }

    const current = existingRes.rows[0];
    const nextStatus = status !== undefined ? status : current.status;

    if (!ALLOWED_ORDER_STATUSES.includes(nextStatus)) {
      throw new HttpError(400, 'สถานะคำสั่งซื้อไม่ถูกต้อง');
    }
    if (
      current.status === 'CANCELLED' &&
      nextStatus !== 'CANCELLED' &&
      current.payment_method === 'QR' &&
      (String(current.cancel_reason || '').startsWith('ลูกค้าไม่ได้กดยืนยัน') ||
        String(current.cancel_reason || '').startsWith('Admin ไม่ได้ตรวจสอบ'))
    ) {
      throw new HttpError(409, 'ออเดอร์ QR ที่หมดเวลาแล้วเปิดกลับไม่ได้ กรุณาให้ลูกค้าสั่งซื้อใหม่');
    }
    if (
      current.payment_method === 'QR' &&
      current.status === 'PENDING' &&
      current.payment_expired === true &&
      !current.slip_url &&
      nextStatus !== 'CANCELLED'
    ) {
      await client.query('ROLLBACK');
      hasBegun = false;
      const cancellation = await cancelExpiredQrOrder(current.id);
      throw new HttpError(409, cancellation.reason || 'หมดเวลายืนยันและออเดอร์ถูกยกเลิกแล้ว');
    }
    if (
      nextStatus === 'PAID' &&
      current.payment_method === 'QR' &&
      !current.customer_confirmed_at &&
      !current.slip_url
    ) {
      throw new HttpError(409, 'ยังยืนยันไม่ได้: ลูกค้ายังไม่ได้กดยืนยันการชำระเงิน');
    }
    if (
      nextStatus === 'SHIPPED' &&
      current.payment_method === 'QR' &&
      current.status !== 'PAID'
    ) {
      throw new HttpError(409, 'ต้องยืนยันการชำระเงินเป็น PAID ก่อนจัดส่งออเดอร์ QR');
    }
    if (nextStatus === 'LOST' && current.status !== 'SHIPPED' && current.status !== 'LOST') {
      throw new HttpError(409, 'บันทึกพัสดุสูญหายได้หลังเปลี่ยนสถานะเป็น SHIPPED แล้วเท่านั้น');
    }
    if (nextStatus === 'LOST' && !submittedLossReason && !current.loss_reason) {
      throw new HttpError(400, 'กรุณาระบุสาเหตุที่พัสดุสูญหาย');
    }

    let stockAction: 'none' | 'restored' | 'deducted' = 'none';

    if (current.status !== 'CANCELLED' && nextStatus === 'CANCELLED' && current.status !== 'LOST') {
      // เปลี่ยนเป็น CANCELLED → คืนสต็อกสินค้ากลับเข้าคลัง
      const itemsRes = await client.query(
        `SELECT product_id, quantity FROM "OrderItem" WHERE order_id = $1`,
        [current.id]
      );
      const aggregated = aggregateOrderItems(itemsRes.rows);
      for (const item of aggregated) {
        await client.query(
          `UPDATE "Product" SET stock_quantity = stock_quantity + $1 WHERE id = $2`,
          [item.quantity, item.product_id]
        );
      }
      stockAction = 'restored';
    } else if (current.status === 'CANCELLED' && nextStatus !== 'CANCELLED') {
      // เปลี่ยนกลับจาก CANCELLED → ตรวจและตัดสต็อกออกจากคลังอีกครั้ง
      const itemsRes = await client.query(
        `SELECT product_id, quantity FROM "OrderItem" WHERE order_id = $1`,
        [current.id]
      );
      const aggregated = aggregateOrderItems(itemsRes.rows);
      for (const item of aggregated) {
        const prodRes = await client.query(
          `SELECT id, name, stock_quantity FROM "Product" WHERE id = $1 FOR UPDATE`,
          [item.product_id]
        );
        if (prodRes.rows.length === 0) {
          throw new HttpError(400, `ไม่สามารถเปลี่ยนสถานะกลับได้ เนื่องจากไม่พบสินค้า ID: ${item.product_id} ในระบบแล้ว`);
        }
        const prod = prodRes.rows[0];
        if (Number(prod.stock_quantity) < item.quantity) {
          throw new HttpError(
            400,
            `ไม่สามารถเปลี่ยนสถานะกลับได้ เนื่องจากสินค้า "${prod.name}" มีสต็อกไม่พอ (เหลือ ${prod.stock_quantity} ชิ้น, ต้องการ ${item.quantity} ชิ้น)`
          );
        }
        await client.query(
          `UPDATE "Product" SET stock_quantity = stock_quantity - $1 WHERE id = $2 AND stock_quantity >= $1`,
          [item.quantity, item.product_id]
        );
      }
      stockAction = 'deducted';
    }

    const nextCarrier =
      shipping_carrier !== undefined
        ? typeof shipping_carrier === 'string' && shipping_carrier.trim()
          ? shipping_carrier.trim().slice(0, 100)
          : null
        : current.shipping_carrier;

    const nextTracking =
      tracking_number !== undefined
        ? typeof tracking_number === 'string' && tracking_number.trim()
          ? tracking_number.trim().slice(0, 100)
          : null
        : current.tracking_number;

    const nextShippedAt =
      nextStatus === 'SHIPPED' ? current.shipped_at || new Date() : current.shipped_at;
    const nextCancelReason =
      nextStatus === 'CANCELLED'
        ? submittedCancelReason || current.cancel_reason || 'ยกเลิกโดยผู้ดูแลระบบ'
        : null;
    const nextLossReason =
      nextStatus === 'LOST'
        ? submittedLossReason || current.loss_reason
        : current.loss_reason;

    const result = await client.query(
      `UPDATE "Order"
       SET status = $1,
           shipping_carrier = $2,
           tracking_number = $3,
           shipped_at = $4,
           cancel_reason = $5,
           loss_reason = $6
       WHERE id = $7
       RETURNING id, customer_name, customer_phone, shipping_address, payment_method,
                 total_price, status, created_at, slip_url, slip_uploaded_at,
                 customer_confirmed_at, payment_expires_at, cancel_reason, loss_reason,
                 shipping_carrier, tracking_number, shipped_at`,
      [
        nextStatus,
        nextCarrier,
        nextTracking,
        nextShippedAt,
        nextCancelReason,
        nextLossReason,
        current.id,
      ]
    );

    await client.query('COMMIT');

    return res.json({
      message: 'อัปเดตคำสั่งซื้อสำเร็จ!',
      order: result.rows[0],
      stock_action: stockAction,
    });
  } catch (error: unknown) {
    if (hasBegun) {
      await client.query('ROLLBACK').catch(() => {});
    }
    if (error instanceof HttpError) {
      return res.status(error.status).json({ message: error.message });
    }
    const code = getPgCode(error);
    if (code === '22P02' || code === '22003') {
      return res.status(400).json({ message: 'รูปแบบรหัสคำสั่งซื้อไม่ถูกต้อง' });
    }
    console.error('UPDATE ORDER ERROR:', error);
    return res.status(500).json({ message: `อัปเดตสถานะออเดอร์ไม่สำเร็จ: ${getErrorMessage(error)}` });
  } finally {
    client.release();
  }
});

const startServer = async () => {
  try {
    await ensureOrderColumns();
    await ensureDefaultCategories();
    await cancelExpiredQrOrders();
    setInterval(() => {
      void runQrExpirySweep();
    }, 30_000);
    app.listen(PORT, () => {
      console.log(`http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('STARTUP ERROR (ไม่สามารถเตรียมตารางฐานข้อมูลได้):', error);
    process.exit(1);
  }
};

startServer();
