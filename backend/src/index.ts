import 'dotenv/config';
import express, { Request, Response } from 'express';
import cors from 'cors';
import { db } from './prisma/db.js';

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// 1. เช็กสถานะเซิร์ฟเวอร์และฐานข้อมูล
app.get('/api/health', async (req: Request, res: Response) => {
  try {
    const categories = await db.orm.public.Category.all();
    res.json({
      status: 'ok',
      message: 'API is running',
      categoriesCount: categories.length,
    });
  } catch (error) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// 2. ดึงหมวดหมู่สินค้าทั้งหมด
app.get('/api/categories', async (req: Request, res: Response) => {
  try {
    const categories = await db.orm.public.Category.all();
    res.json(categories);
  } catch (error) {
    res.status(500).json({ message: 'ดึงข้อมูลหมวดหมู่ไม่สำเร็จ' });
  }
});

// 3. ดึงสินค้าทั้งหมด
app.get('/api/products', async (req: Request, res: Response) => {
  try {
    const products = await db.orm.public.Product.all();
    res.json(products);
  } catch (error) {
    res.status(500).json({ message: 'ดึงข้อมูลสินค้าไม่สำเร็จ' });
  }
});

// 4. Route ชั่วคราวสำหรับสร้างหมวดหมู่และสินค้าตัวอย่าง
app.post('/api/seed', async (req: Request, res: Response) => {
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
      const tshirtCat = categories.find((c: any) => c.name === 'T-Shirts') || categories[0];
      const hoodieCat = categories.find((c: any) => c.name === 'Hoodies') || categories[0];
      const pantCat = categories.find((c: any) => c.name === 'Pants') || categories[0];

      await db.orm.public.Product.create({
        name: 'OVERSIZED HEAVY TEE - SHADOW BLACK',
        description: 'เสื้อยืดทรง Oversize ผ้า Cotton 100% หนานุ่ม สีดำด้านดุ ๆ',
        price: 590,
        stock_quantity: 25,
        category_id: tshirtCat.id,
        image_url: 'https://images.unsplash.com/photo-1583743814966-8936f5b7be1a?w=500&q=80',
      });

      await db.orm.public.Product.create({
        name: 'DISTRESSED ZIP HOODIE - PHANTOM',
        description: 'ฮู้ดดี้ซิปแต่งขาดสไตล์ Streetwear ทรง Boxy',
        price: 1490,
        stock_quantity: 12,
        category_id: hoodieCat.id,
        image_url: 'https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=500&q=80',
      });

      await db.orm.public.Product.create({
        name: 'CARGO PARACHUTE PANTS - STEALTH',
        description: 'กางเกงคาร์โก้ทรงพาราชูต ผ้าร่มกันละอองน้ำ มีเชือกรูดปลายขา',
        price: 1190,
        stock_quantity: 8,
        category_id: pantCat.id,
        image_url: 'https://images.unsplash.com/photo-1517438476312-10d79c077509?w=500&q=80',
      });

      await db.orm.public.Product.create({
        name: 'GRAPHIC ACID WASH TEE - NOIR',
        description: 'เสื้อยืดฟอกเฟดสีดำเทา ลายสกรีนสไตล์ Cyber Street',
        price: 690,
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

// 5. สร้างคำสั่งซื้อใหม่ + ตัดสต็อกสินค้า
app.post('/api/orders', async (req: Request, res: Response) => {
  try {
    const { customer_name, customer_phone, customer_address, payment_method, items } = req.body;

    if (!customer_name || !customer_phone || !customer_address || !items || items.length === 0) {
      return res.status(400).json({ message: 'กรุณากรอกข้อมูลให้ครบและมีสินค้าในตะกร้า' });
    }

    // ดึงสินค้าทั้งหมดมาเช็ก (เลี่ยง findFirst ที่ไม่มีใน Prisma 8)
    const allProducts = await db.orm.public.Product.all();

    let totalAmount = 0;
    const verifiedItems: { product_id: any; quantity: number; unit_price: number; current_stock: number }[] = [];

    for (const item of items) {
      const product = allProducts.find((p: any) => String(p.id) === String(item.product_id));
      if (!product) {
        return res.status(404).json({ message: `ไม่พบสินค้า ID: ${item.product_id}` });
      }
      if (product.stock_quantity < item.quantity) {
        return res.status(400).json({ message: `สินค้า "${product.name}" มีสต็อกไม่เพียงพอ` });
      }

      const unitPrice = Number(product.price);
      totalAmount += unitPrice * item.quantity;
      verifiedItems.push({
        product_id: product.id,
        quantity: item.quantity,
        unit_price: unitPrice,
        current_stock: product.stock_quantity,
      });
    }

    // บันทึกคำสั่งซื้อลงตาราง Order
    const newOrder = await db.orm.public.Order.create({
      customer_name,
      customer_phone,
      customer_address,
      payment_method: payment_method || 'COD',
      total_amount: totalAmount,
      status: 'PENDING',
    });

    // บันทึกรายการสินค้าใน OrderItem และตัดสต็อก
    for (const vItem of verifiedItems) {
      await db.orm.public.OrderItem.create({
        order_id: newOrder.id,
        product_id: vItem.product_id,
        quantity: vItem.quantity,
        unit_price: vItem.unit_price,
      });

      await db.orm.public.Product.update(
        { id: vItem.product_id },
        { stock_quantity: vItem.current_stock - vItem.quantity }
      );
    }

    res.status(201).json({
      message: 'สั่งซื้อสำเร็จ!',
      order: newOrder,
    });
  } catch (error: any) {
    console.error('ORDER ERROR:', error);
    res.status(500).json({
      message: `เกิดข้อผิดพลาดในการบันทึกคำสั่งซื้อ: ${error?.message || error}`,
    });
  }
});



app.listen(PORT, () => {
  console.log(`http://localhost:${PORT}`);
});
