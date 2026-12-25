# 🖤 Black Streetwear E-Commerce Platform

ระบบร้านค้าออนไลน์ Black Streetwear (React + Vite) พร้อมตะกร้าสินค้า การชำระเงิน COD/QR และหน้า Admin สำหรับจัดการสินค้า หมวดหมู่ สต็อก และคำสั่งซื้อ

---

## 🛠️ Tech Stack & Infrastructure
* **Frontend:** React + Vite — *Port `5173`*
* **Backend:** Node.js, Express.js — *Port `5000`*
* **Database & ORM:** PostgreSQL 16 (Docker), Prisma ORM
* **Authentication & Images:** JWT (Admin Auth), URL รูปสินค้า, QR asset ใน `frontend/public`
* **QR payment:** ลูกค้ายืนยันการชำระเงินในระบบ และ Admin ตรวจสอบยอดก่อนยืนยันคำสั่งซื้อ

---

## 🏗️ 1. System Architecture (สถาปัตยกรรมระบบ)

ภาพรวมการเชื่อมต่อระหว่างหน้าร้าน, API, ฐานข้อมูล และ URL ของรูปภาพ

```mermaid
flowchart LR
    subgraph Client ["Frontend (React + Vite :5173)"]
        UI[Storefront UI]
        Cart[(LocalStorage Cart)]
        AdminUI[Admin Dashboard]
    end

    subgraph Server ["Backend (Node.js + Express :5000)"]
        API[REST API Routes]
        Auth[JWT Auth Middleware]
        Logic[Order & Stock Controller]
    end

    subgraph Storage ["Infrastructure"]
        DB[(PostgreSQL :5432)]
        QR[frontend/public/pea-promptpay-qr.jpg]
        ProductImages[Product image URLs]
    end

    UI <--> Cart
    UI -->|HTTP/JSON| API
    AdminUI -->|HTTP + Bearer Token| Auth --> API
    API --> Logic <-->|Prisma ORM| DB
    UI -->|Static QR asset| QR
    Logic --> ProductImages
```

---

## 🗄️ 2. Database Design (ER Diagram)

ออกแบบให้รองรับการเก็บข้อมูลแบบ **Snapshot** ในตาราง `ORDER_ITEMS` เพื่อป้องกันไม่ให้บิลย้อนหลังของลูกค้าเปลี่ยนราคาตามการแก้ไขของแอดมินในอนาคต

```mermaid
erDiagram
    CATEGORIES ||--o{ PRODUCTS : "categorizes"
    PRODUCTS ||--o{ ORDER_ITEMS : "referenced_in"
    ORDERS ||--|{ ORDER_ITEMS : "contains"

    CATEGORIES {
        int id PK
        string name "ชื่อหมวดหมู่ (เช่น Tops, Bottoms, Outerwear)"
    }

    PRODUCTS {
        int id PK
        int category_id FK
        string name
        string description
        decimal price
        int stock_quantity
        string image_url
        datetime created_at
    }

    ORDERS {
        int id PK
        string customer_name
        string customer_phone
        string shipping_address
        decimal total_price
        string payment_method "COD | QR_SCAN"
        string status "pending | paid | shipped | cancelled"
        datetime created_at
    }

    ORDER_ITEMS {
        int id PK
        int order_id FK
        int product_id FK
        string product_name "Snapshot ชื่อสินค้า ณ ตอนซื้อ"
        decimal price "Snapshot ราคาต่อชิ้น ณ ตอนซื้อ"
        decimal discount "ส่วนลด (ถ้ามี)"
        int quantity "จำนวนชิ้น"
        decimal total "ราคารวมของรายการนี้"
    }

    SHOP_SETTINGS {
        int id PK
        string qr_code_url "ลิงก์รูปภาพ QR Code รับเงินของร้าน"
        datetime updated_at
    }
```

---

## 🔄 3. Core Workflows (Sequence Diagrams)

### 3.1 การสั่งซื้อและตัดสต็อก (Checkout & Concurrency Control)
ใช้ **Database Transaction** และ **Atomic Update** เพื่อป้องกันปัญหาลูกค้ากดซื้อสินค้าชิ้นสุดท้ายพร้อมกันจนสต็อกติดลบ

```mermaid
sequenceDiagram
    autonumber
    actor Customer as ลูกค้า (React + Vite)
    participant API as Backend (Node.js)
    participant DB as PostgreSQL

    Customer->>API: POST /api/orders (items: [{productId, qty}], ที่อยู่, paymentMethod)
    activate API
    API->>DB: BEGIN TRANSACTION
    activate DB

    loop ตรวจสอบสินค้าทีละรายการ
        API->>DB: UPDATE products SET stock = stock - qty WHERE id = ? AND stock >= qty
        alt สต็อกไม่พอ (0 rows affected)
            DB-->>API: Failed
            API->>DB: ROLLBACK
            API-->>Customer: 400 Bad Request ("สินค้าหมดสต็อก")
        else สต็อกเพียงพอ
            DB-->>API: Success + ส่งราคาจริงกลับมา
        end
    end

    API->>API: คำนวณยอดรวมสุทธิ (Total Price) ฝั่ง Server
    API->>DB: INSERT INTO orders & order_items
    API->>DB: COMMIT TRANSACTION
    deactivate DB

    API-->>Customer: 201 Created (ส่ง Order ID + ข้อมูลบิล)
    deactivate API

    alt paymentMethod == "QR_SCAN"
        Customer->>API: GET /api/settings/qr
        API-->>Customer: ส่ง URL รูป QR Code ของร้าน
        Customer->>Customer: แสดงหน้ายืนยันคำสั่งซื้อ + รูป QR Code
    else paymentMethod == "COD"
        Customer->>Customer: แสดงหน้ายืนยันคำสั่งซื้อ (ชำระเงินปลายทาง)
    end
```

### 3.2 ระบบจัดการหลังบ้าน (Admin Flow)

```mermaid
sequenceDiagram
    autonumber
    actor Admin as แอดมิน
    participant UI as Admin Dashboard
    participant API as Backend (Node.js)
    participant DB as PostgreSQL

    Admin->>UI: กรอก Username / Password
    UI->>API: POST /api/admin/login
    API-->>UI: ส่ง JWT Token

    Note over UI,API: ทุก Request หลังจากนี้ต้องแนบ Header: Authorization: Bearer <token>

    Admin->>UI: เพิ่มสินค้าใหม่ / อัปเดตสต็อก / อัปโหลดรูป QR Code
    UI->>API: POST / PATCH / PUT (FormData / JSON)
    API->>DB: บันทึกข้อมูลลง PostgreSQL
    DB-->>API: Success
    API-->>UI: 200 OK (อัปเดตหน้า Dashboard)
```

---

## 📡 4. API Specification (ข้อตกลงการรับ-ส่งข้อมูล)

### 4.1 ฝั่งหน้าร้าน (Public API)

| Method | Endpoint | คำอธิบาย | Request / Query | Response ตัวอย่าง |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/categories` | ดึงหมวดหมู่สินค้าทั้งหมด | - | `[{"id": 1, "name": "T-Shirts"}]` |
| `GET` | `/api/products` | ดึงรายการสินค้าที่เปิดขายอยู่ (`is_active = TRUE`) | `?category_id=1` (Optional) | `[{"id": 10, "name": "Black Tee", "price": 590, "stock_quantity": 15, ...}]` |
| `GET` | `/api/settings/qr` | ดึงรูปภาพ QR Code ปัจจุบันของร้าน | - | `{"qr_code_url": "/uploads/qr-shop.png"}` |
| `POST` | `/api/orders` | สร้างคำสั่งซื้อและตัดสต็อก | **JSON Body** *(ดูด้านล่าง)* | `201 Created` พร้อมข้อมูล Order |
| `GET` | `/api/orders/:id` | ดูรายละเอียดบิลหลังสั่งซื้อ | `id` ของ Order | ข้อมูล Order + รายการสินค้าในบิล |

**ตัวอย่าง Request Body ของ `POST /api/orders`:**
*(หมายเหตุ: หน้าบ้านห้ามส่งราคามา ให้ส่งเฉพาะรหัสสินค้าและจำนวน)*
```json
{
  "customer_name": "ธนกฤต สายสตรีท",
  "customer_phone": "0891234567",
  "shipping_address": "99/1 ถ.สุขุมวิท กรุงเทพฯ 10110",
  "payment_method": "QR_SCAN",
  "items": [
    { "product_id": 10, "quantity": 2 },
    { "product_id": 12, "quantity": 1 }
  ]
}
```

### 4.2 ฝั่งแอดมิน (Admin API - ต้องแนบ `Authorization: Bearer <token>`)

| Method | Endpoint | คำอธิบาย | รูปแบบข้อมูลที่ส่ง |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/admin/login` | เข้าสู่ระบบแอดมิน | JSON: `{ "username", "password" }` |
| `POST` | `/api/categories` | เพิ่มหมวดหมู่ (Admin) | JSON: `{ "name": "Shoes" }` |
| `POST` | `/api/products` | เพิ่มสินค้า (Admin) | JSON พร้อม `image_url` |
| `PUT` | `/api/products/:id` | แก้ไขสินค้า/สต็อก (Admin) | JSON พร้อม `image_url` |
| `DELETE` | `/api/products/:id` | ลบสินค้าออกจากระบบ (Admin) | - |
| `POST` | `/api/orders` | สร้างออเดอร์และตัดสต็อก | JSON |
| `POST` | `/api/orders/:id/confirm-payment` | ลูกค้ายืนยันชำระ QR โดยไม่ส่งสลิป | JSON พร้อม payment token |
| `GET` | `/api/orders` | ดูคำสั่งซื้อทั้งหมด (Admin) | Bearer token |
| `PUT` | `/api/orders/:id` | อัปเดตสถานะ/บันทึกพัสดุสูญหาย | JSON พร้อมเหตุผลเมื่อยกเลิกหรือ LOST |
| `DELETE` | `/api/orders/:id` | ลบคำสั่งซื้อ (คืนสต็อกอัตโนมัติถ้าสถานะเป็น `PENDING` หรือ `PAID`) | Bearer token |
| `GET` / `POST` | `/api/admin/inventory/losses` | ดูประวัติ/บันทึกของหายและปรับสต็อก (Admin) | POST JSON: product, quantity, reason |
| `DELETE` | `/api/admin/inventory/losses/:id` | ลบประวัติสินค้าสูญหาย (คืนสต็อกกลับเข้าคลัง) | Bearer token |

การชำระเงิน QR ไม่รับหรือจัดเก็บสลิป ลูกค้าต้องกดยืนยันภายใน 240 วินาที
และ Admin ตรวจสอบยอดจากช่องทางรับชำระก่อนเปลี่ยนเป็น `PAID` ภายใน 35 วัน
ระบบจะยกเลิกและคืนสต็อกเมื่อหมดเวลา พร้อมเก็บเหตุผลการยกเลิกไว้ให้ลูกค้าและ
Admin ตรวจสอบได้ การแจ้งเตือนแสดงใน Toast และศูนย์แจ้งเตือนภายในเว็บไซต์
หน้า Admin ตรวจออเดอร์ใหม่ทุก 30 วินาทีขณะเปิดหน้า และบันทึกรายการที่เคยเห็น
ไว้ในเบราว์เซอร์เดียวกัน

---

## 📁 5. Project Structure (โครงสร้างโฟลเดอร์)

```text
E-ComProject/
├── backend/
│   ├── src/index.ts                    # Express API และ logic สต็อก/ออเดอร์
│   ├── src/prisma/contract.prisma      # Prisma database contract
│   └── uploads/slips/                  # ไฟล์สลิปเก่าถ้ามี; ระบบใหม่ไม่เพิ่มไฟล์
└── frontend/
    ├── public/pea-promptpay-qr.jpg     # QR asset ที่เรียกผ่าน URL
    └── src/App.jsx                     # Storefront และ Admin UI
```

---

## 🚀 6. Getting Started (วิธีรันโปรเจคสำหรับทีมพัฒนา)

### ขั้นตอนที่ 1: รันฐานข้อมูล PostgreSQL (Docker)
```bash
docker compose up -d
```

### ขั้นตอนที่ 2: ตั้งค่าและรัน Backend (Node.js)
```bash
cd backend
npm install
# คัดลอก .env.example เป็น .env และใส่ค่า DATABASE_URL="postgresql://admin:password123@localhost:5433/streetwear_postgres"
# รวมถึง ADMIN_USERNAME, ADMIN_PASSWORD และ JWT_SECRET
npm run dev
```

*(หมายเหตุ: ดูคู่มือแบบละเอียดทีละขั้นตอนและการนำเข้าข้อมูลเริ่มต้น `backend/database_backup.sql` ได้ใน [readme.txt](readme.txt))*

### ขั้นตอนที่ 3: รัน Frontend (React + Vite)
```bash
cd frontend
npm install
npm run dev
```
เปิด URL ที่ Vite แสดง (ปกติ `http://localhost:5173` และหน้า Admin ที่ `http://localhost:5173/admin`)

---

## 📋 7. Handover Checklist (สำหรับผู้รับช่วงต่อโปรเจกต์)

### สิ่งที่ทำเสร็จแล้วและพร้อมใช้งาน
- **หน้าร้านค้า:** แยก Campaign 01 Full Set เป็นรายชิ้น (`Shop the Look`), ค้นหา, กรองหมวดหมู่, เรียงลำดับราคา/ชื่อ/มาใหม่, ปุ่มซ่อน/แสดงสินค้าหมด, Wishlist, Quick View, ตารางไซซ์, ปุ่มถังขยะลบสินค้าใน BAG, Dark/Light Mode และเสียง SFX
- **การชำระเงิน & ติดตามออเดอร์:** PromptPay QR (จับเวลา 240 วินาที + หมดเวลาคืนสต็อกอัตโนมัติ), COD, และดึงออเดอร์ข้ามเครื่องด้วย Order ID + เบอร์โทร
- **หน้า Admin:** ปุ่มโชว์/ซ่อนรหัสผ่านตอน Login, **Dashboard Summary** (ยอดขายรวม/วันนี้, รอตรวจสลิป, จัดส่ง/สูญหาย, แจ้งเตือนสต็อกใกล้หมด/หมด), จัดการสินค้า (เรียงลำดับ + กรองสถานะสต็อก), จัดการออเดอร์ (อัปเดตสถานะ/เลขพัสดุ/ลบ), และจัดการสต็อกสูญหาย (บันทึก/ลบพร้อมคืนสต็อก)

### สิ่งที่ผู้รับช่วงต่อควรตั้งค่าและต่อยอด
1. **ก่อนเปิดขายจริง (Config):**
   - เปลี่ยน `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `JWT_SECRET` ใน `backend/.env` ให้ปลอดภัย
   - เปลี่ยนรูป QR รับเงินจริงของร้านที่ `frontend/public/pea-promptpay-qr.jpg`
   - ล้างออเดอร์ทดสอบก่อนเปิดใช้งานจริง (ดูคำสั่ง SQL ใน [readme.txt](readme.txt) หัวข้อที่ 7)
2. **ฟีเจอร์ที่แนะนำให้ต่อยอดในอนาคต:**
   - สต็อกแยกตามไซซ์ (ปัจจุบัน `Product.stock_quantity` เป็นสต็อกรวมของสินค้า)
   - ค่าจัดส่ง / เงื่อนไขส่งฟรี และโค้ดส่วนลดในหน้า Checkout
   - อัปโหลดรูปสินค้าจากเครื่องโดยตรงในหน้า Admin (ปัจจุบันใส่เป็น URL)
   - ช่องทางติดต่อร้าน (LINE OA / IG) และหน้านโยบายเปลี่ยนไซซ์/คืนสินค้าใน Footer

---

## 📤 8. Export & ส่งต่อผ่าน GitHub (สำหรับผู้ส่ง)

1. **Export ฐานข้อมูลล่าสุดลง `backend/database_backup.sql`** *(รัน while Docker เปิดอยู่, ใช้ `cmd /c` บน Windows เพื่อให้ได้ UTF-8)*:
   ```powershell
   cmd /c "docker exec streetwear_postgres pg_dump -U admin -d streetwear_postgres --clean --if-exists > backend\database_backup.sql"
   ```
2. **สิ่งที่ตามขึ้น GitHub vs ไม่ตามขึ้น GitHub:**
   - **ตามขึ้น GitHub:** โค้ด `backend/` + `frontend/`, `docker-compose.yml`, รูปสินค้า/QR ใน `frontend/public/` และ `backend/database_backup.sql`
   - **ไม่ตามขึ้น GitHub:** `backend/.env` (ติด `.gitignore` เพื่อความปลอดภัย) ให้ส่งให้ผู้รับแยกทางแชทส่วนตัว หรือให้ผู้รับสร้างใหม่ตาม [readme.txt](readme.txt) — ส่วนผู้รับเมื่อ `docker compose up -d` แล้วให้นำเข้า `backend/database_backup.sql` เพื่อกู้คืนข้อมูลครบ 100%
3. **Push ขึ้น GitHub:**
   ```powershell
   git add .
   git status
   git commit -m "Update features, docs, and latest database backup"
   git push
   ```