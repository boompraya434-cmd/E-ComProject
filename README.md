# 🖤 Black Streetwear E-Commerce Platform

ระบบร้านค้าออนไลน์ขายเสื้อผ้าแนวสตรีทธีมดำ (Black Streetwear) พร้อมระบบตะกร้าสินค้า การเลือกชำระเงิน (COD / สแกน QR Code) และระบบหลังบ้านสำหรับแอดมินจัดการสต็อกและตรวจสอบคำสั่งซื้อ

---

## 🛠️ Tech Stack & Infrastructure
* **Frontend:** Next.js (React, Tailwind CSS) — *Port `3000`*
* **Backend:** Node.js, Express.js — *Port `5000`*
* **Database & ORM:** PostgreSQL 16 (Docker), Prisma ORM
* **Authentication & Storage:** JWT (Admin Auth), Multer (Image Upload)

---

## 🏗️ 1. System Architecture (สถาปัตยกรรมระบบ)

ภาพรวมการเชื่อมต่อระหว่างฝั่งหน้าบ้าน (Client), หลังบ้าน (API Server), ฐานข้อมูล และพื้นที่จัดเก็บรูปภาพ

```mermaid
flowchart LR
    subgraph Client ["Frontend (Next.js :3000)"]
        UI[Storefront UI]
        Cart[(LocalStorage Cart)]
        AdminUI[Admin Dashboard]
    end

    subgraph Server ["Backend (Node.js + Express :5000)"]
        API[REST API Routes]
        Auth[JWT Auth Middleware]
        Upload[Multer File Handler]
        Logic[Order & Stock Controller]
    end

    subgraph Storage ["Infrastructure (Docker / Local)"]
        DB[(PostgreSQL :5432)]
        Files[/uploads/ Images/]
    end

    UI <--> Cart
    UI -->|HTTP/JSON| API
    AdminUI -->|HTTP + Bearer Token| Auth --> API
    API --> Logic <-->|Prisma ORM| DB
    API --> Upload --> Files
    Files -.->|Static Files| UI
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
    actor Customer as ลูกค้า (Next.js)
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
| `GET` | `/api/products` | ดึงรายการสินค้าทั้งหมด | `?category_id=1` (Optional) | `[{"id": 10, "name": "Black Tee", "price": 590, "stock_quantity": 15, ...}]` |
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
| `POST` | `/api/admin/products` | เพิ่มสินค้าใหม่ | `multipart/form-data` (แนบไฟล์ `image`) |
| `PATCH` | `/api/admin/products/:id` | แก้ไขข้อมูล / อัปเดตจำนวนสต็อก | JSON หรือ `multipart/form-data` |
| `DELETE` | `/api/admin/products/:id` | ลบสินค้าออกจากระบบ | - |
| `PUT` | `/api/admin/settings/qr` | อัปโหลด/เปลี่ยนรูป QR Code ร้าน | `multipart/form-data` (แนบไฟล์ `qr_image`) |
| `GET` | `/api/admin/orders` | ดูคำสั่งซื้อทั้งหมดของลูกค้า | `?status=pending` (Optional) |
| `PATCH` | `/api/admin/orders/:id/status` | อัปเดตสถานะการจัดส่ง/ชำระเงิน | JSON: `{ "status": "shipped" }` |

---

## 📁 5. Project Structure (โครงสร้างโฟลเดอร์)

```text
streetwear-project/
├── docker-compose.yml          # ไฟล์รัน PostgreSQL Container
├── README.md                   # เอกสาร System Design (ไฟล์นี้)
├── backend/                    # Node.js + Express Server
│   ├── prisma/
│   │   └── schema.prisma       # Database Schema
│   ├── uploads/                # โฟลเดอร์เก็บรูปสินค้า & QR Code
│   └── src/
│       ├── config/             # ตั้งค่า Prisma Client
│       ├── middlewares/        # ตรวจสอบ JWT Token & Multer Upload
│       ├── controllers/        # Business Logic (คำนวณยอด, ตัดสต็อก)
│       ├── routes/             # เส้นทาง API Endpoints
│       └── server.js           # Entry Point
└── frontend/                   # Next.js Application
    └── src/
        ├── app/                # หน้าเว็บ (/, /cart, /checkout/[id], /admin)
        ├── components/         # UI Components (Navbar, ProductCard, CartDrawer)
        └── context/            # จัดการ State ตะกร้าสินค้า (CartContext)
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
# สร้างไฟล์ .env และใส่ DATABASE_URL="postgresql://admin:password123@localhost:5432/streetwear_shop?schema=public"
npx prisma migrate dev --name init
npm run dev
```

### ขั้นตอนที่ 3: รัน Frontend (Next.js)
```bash
cd frontend
npm install
npm run dev
```