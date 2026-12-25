คู่มือเริ่มต้นโปรเจกต์ร้านค้าออนไลน์ VOID® Streetwear (ฉบับจับมือทำ)
==================================================================

เอกสารนี้อธิบายวิธีเตรียมเครื่อง ติดตั้ง และเปิดใช้งานโปรเจกต์บน Windows
สำหรับผู้ที่เริ่มต้นจากศูนย์ โดยไม่ต้องมีพื้นฐานมาก่อน

1. โครงสร้างโปรเจกต์ (แต่ละไฟล์ทำหน้าที่อะไร)
---------------------------------------------
- docker-compose.yml            : ตั้งค่าฐานข้อมูล PostgreSQL ใน Docker (พอร์ต 5433)
- backend/                      : เซิร์ฟเวอร์ API (Node.js + Express + TypeScript)
  - backend/.env                : ไฟล์ตั้งค่าความลับ (รหัสผ่าน DB, บัญชี Admin, JWT) *ห้ามแชร์หรือส่งขึ้น Git*
  - backend/.env.example        : ตัวอย่างไฟล์ .env สำหรับคัดลอกไปสร้าง .env ครั้งแรก
  - backend/database_backup.sql : ไฟล์สำรองข้อมูลเริ่มต้น (มีสินค้า, หมวดหมู่ และโครงสร้างตารางพร้อมใช้งาน)
  - backend/src/index.ts        : โค้ด API หลัก (สินค้า, คำสั่งซื้อ, ตัดสต็อก, QR Timeout, Admin)
  - backend/src/prisma/         : โครงสร้างตารางฐานข้อมูล (contract.prisma) และตัวเชื่อมต่อ DB (db.ts)
- frontend/                     : หน้าเว็บร้านค้าและหน้า Admin (React + Vite)
  - frontend/src/App.jsx        : หน้าเว็บร้านค้า (Hero, ค้นหา, หมวดหมู่, รายการโปรด, ถุงช้อปปิ้ง, Checkout, Admin)
  - frontend/src/App.css        : ธีมสี Light/Dark, สไตล์ Editorial, การ์ดสินค้า 3:4, และแอนิเมชัน
  - frontend/src/services/api.js: ตัวเชื่อมต่อ API จากหน้าเว็บไปยัง Backend (http://localhost:5000/api)
  - frontend/src/utils/sfx.js   : ระบบเสียงประกอบ UI (Web Audio API) เปิด/ปิดได้ที่ปุ่ม SFX บนเว็บ
  - frontend/public/images/     : รูปภาพ Lookbook และรูปสินค้าสตูดิโอ
  - frontend/public/pea-promptpay-qr.jpg : รูป QR PromptPay สำหรับรับชำระเงิน

2. สิ่งที่ต้องติดตั้งบนเครื่องก่อน (ทำครั้งเดียว)
-----------------------------------------------
1. Docker Desktop   : ดาวน์โหลดและติดตั้ง จากนั้น **เปิดโปรแกรม Docker Desktop ทิ้งไว้**
2. Node.js รุ่น 22  : ดาวน์โหลดรุ่น LTS (จะได้โปรแกรม npm มาพร้อมกัน)
3. VS Code / PowerShell : สำหรับพิมพ์คำสั่งรันโปรเจกต์

ตรวจสอบว่าติดตั้งครบแล้ว โดยเปิด PowerShell แล้วพิมพ์ทีละบรรทัด:
    node --version
    npm --version
    docker --version
    docker compose version

3. วิธีตั้งค่าและรันโปรเจกต์ครั้งแรก (ทำตามลำดับ 1 -> 5)
--------------------------------------------------------
*หมายเหตุ: เปลี่ยน path `E:\E-com-For-me` ด้านล่างให้ตรงกับโฟลเดอร์ที่เก็บโปรเจกต์ในเครื่องของคุณ*

ขั้นที่ 1: เปิดฐานข้อมูล PostgreSQL ด้วย Docker
1. เปิด PowerShell ที่โฟลเดอร์หลักของโปรเจกต์:
    cd E:\E-com-For-me
2. สั่งเปิด PostgreSQL:
    docker compose up -d
3. ตรวจสอบว่าสถานะขึ้น Running/Up แล้ว:
    docker compose ps

(Docker จะสร้าง container ชื่อ `streetwear_postgres` รับการเชื่อมต่อที่พอร์ต `localhost:5433`
และเก็บข้อมูลไว้ใน Docker volume ชื่อ `postgres_data`)

ขั้นที่ 2: ตั้งค่า Backend และสร้างไฟล์ .env
1. เปิด PowerShell หน้าต่างที่ 1 ไปที่โฟลเดอร์ backend:
    cd E:\E-com-For-me\backend
2. ติดตั้งแพ็กเกจ (ครั้งแรกครั้งเดียว):
    npm install
3. สร้างไฟล์ `.env` จากตัวอย่าง (ถ้ายังไม่มีไฟล์ `.env`):
    Copy-Item .env.example .env
4. เปิดไฟล์ `backend\.env` ด้วย VS Code หรือ Notepad แล้วกรอกค่าดังนี้:
    DATABASE_URL="postgresql://admin:password123@localhost:5433/streetwear_postgres"
    PORT=5000
    ADMIN_USERNAME=admin หรือ จะใช้ชื่ออะไรที่คุณต้องการ
    ADMIN_PASSWORD=your_password_here
    JWT_SECRET=ใส่ข้อความสุ่มยาวๆที่คาดเดายาก

ขั้นที่ 3: เตรียมตารางฐานข้อมูลและข้อมูลสินค้าเริ่มต้น
เลือกทำ **วิธีใดวิธีหนึ่ง**:

- [วิธี A - แนะนำ] นำเข้าข้อมูลจากไฟล์สำรอง `backend\database_backup.sql` (ได้ทั้งตารางและสินค้าตัวอย่าง):
  รันใน PowerShell จากโฟลเดอร์ `E:\E-com-For-me`: 
    Get-Content .\backend\database_backup.sql -Raw | docker exec -i streetwear_postgres psql -U admin -d streetwear_postgres

- [วิธี B] สร้างเฉพาะตารางเปล่าตาม schema (สำหรับเริ่มฐานข้อมูลว่าง):
  รันใน PowerShell ที่โฟลเดอร์ `E:\E-com-For-me\backend`:
    npx prisma db init --no-advance-ref

(หมายเหตุเรื่องรุ่น PostgreSQL: docker-compose.yml ใช้ postgres:16-alpine แต่ backend\prisma.config.ts
ประกาศความสามารถ postgres18 ไว้ หากคำสั่งเตรียม schema แจ้งว่ารุ่น PostgreSQL ไม่รองรับ ให้หยุดก่อน
อย่าเปลี่ยนรุ่น image ทันทีหากมีข้อมูลเดิมใน volume)

ขั้นที่ 4: เปิด Backend Server (ห้ามปิดหน้าต่างนี้ระหว่างใช้งาน)
ใน PowerShell ที่ `E:\E-com-For-me\backend` รัน:
    npm run dev
เมื่อสำเร็จจะเห็นข้อความแสดงว่า API ทำงานอยู่ที่:
    http://localhost:5000

ขั้นที่ 5: เปิด Frontend (หน้าเว็บไซต์)
เปิด PowerShell หน้าต่างใหม่ (หน้าต่างที่ 2):
    cd E:\E-com-For-me\frontend
    npm install
    npm run dev
เมื่อสำเร็จ Vite จะแสดงลิงก์หน้าเว็บ โดยปกติคือ:
    http://localhost:5173

(Frontend ติดต่อ Backend ที่ `http://localhost:5000/api` เป็นค่าเริ่มต้น
ถ้า Backend รันพอร์ตอื่น ให้สร้าง `frontend\.env` แล้วกำหนด `VITE_API_URL=http://localhost:พอร์ต/api`)

4. การเข้าใช้งานหน้าเว็บและระบบหลังบ้าน (Admin)
----------------------------------------------
- หน้าร้านค้า      : เปิดเบราว์เซอร์ไปที่ http://localhost:5173
- หน้า Admin       : เปิดไปที่ http://localhost:5173/admin (หรือ http://localhost:5173/#/admin)
- ล็อกอิน Admin    : ใช้ `ADMIN_USERNAME` และ `ADMIN_PASSWORD` ที่ตั้งไว้ใน `backend\.env`

5. สรุปฟีเจอร์สำคัญของระบบ
--------------------------
- หน้าร้านค้า:
  - สลับธีม Light / Dark Mode และเปิด/ปิดเสียง SFX ได้บน Topbar
  - รูป Lookbook หน้าแรก (`CAMPAIGN 01 — SHOP THE LOOK`): แยกสินค้าจาก Full Set ออกเป็นรายชิ้น ให้ลูกค้าเลือกไซซ์และกดใส่ถุงแยกแต่ละชิ้นได้อิสระ
  - ปุ่ม `PRODUCT` บน Topbar สำหรับเลือกหมวดหมู่แล้วเลื่อนลงไปยังสินค้านั้นทันที
  - แถบค้นหาทรง Pill (`คุณกำลังมองหาอะไรอยู่?`) กดเพื่อเปิดช่องค้นหาแบบเต็ม + คำค้นยอดนิยม (กด `Back` เพื่อปิด)
  - ตัวเรียงลำดับสินค้า (แนะนำ, มาใหม่, ราคา ต่ำ->สูง / สูง->ต่ำ, ชื่อ A->Z) และปุ่มสลับ `เฉพาะพร้อมส่ง` (ซ่อนสินค้าหมด / กดซ้ำเพื่อแสดงสินค้าหมดด้วย)
  - ระบบรายการโปรด (Wishlist): กดหัวใจบนสินค้าเพื่อบันทึก และกดหัวใจข้างช่องค้นหาเพื่อดูรายการโปรด
  - Quick Add เลือกไซส์บนการ์ดสินค้า พร้อมแสดงรอบอก/รอบเอว/ไซส์รองเท้า (EU 36–45) และ Quick View
  - ในลิ้นชัก `BAG` มีปุ่มถังขยะสำหรับลบสินค้าออกจากถุงได้ทันที
- การชำระเงินและออเดอร์:
  - รองรับ QR PromptPay (`frontend\public\pea-promptpay-qr.jpg` — QR คงที่ ผู้ซื้อกรอกยอดเองและกดยืนยันภายใน 240 วินาที) และเก็บเงินปลายทาง (COD)
  - หลังกดยืนยัน QR แล้ว Admin ต้องตรวจยอดและเปลี่ยนสถานะเป็น `PAID` ภายใน 35 วัน มิฉะนั้นระบบจะยกเลิกอัตโนมัติและคืนสต็อก
  - หน้า "การสั่งซื้อของคุณ" แสดงออเดอร์ที่สั่งจากเบราว์เซอร์นั้น พร้อมสถานะ, เลขพัสดุ และฟอร์มดึงออเดอร์ข้ามเครื่องด้วยเลขที่ออเดอร์ + เบอร์โทร
- หน้า Admin:
  - หน้า Login มีปุ่มไอคอนดวงตาสำหรับโชว์/ซ่อนรหัสผ่าน
  - **Dashboard Summary (ด้านบนสุด)**: สรุปยอดขายรวม/วันนี้, ออเดอร์รอตรวจสลิป/รอดำเนินการ, จำนวนจัดส่งแล้ว/สูญหาย/ยกเลิก และสถานะคลังสินค้า (ใกล้หมด/หมดสต็อก) พร้อมคลิกกระโดดไปยังรายการนั้นได้ทันที
  - เพิ่ม/แก้ไข/ลบสินค้า (ใส่ลิงก์รูปภาพ เช่น `/images/prod-boxy-hoodie.jpg` หรือ URL ภายนอก), เพิ่มหมวดหมู่, เรียงลำดับสินค้า และกรองสต็อก (ทั้งหมด / พร้อมส่ง / ใกล้หมด <=5 / สินค้าหมด)
  - ตรวจออเดอร์ เปลี่ยนสถานะ (`PENDING`, `PAID`, `SHIPPED`, `LOST`, `CANCELLED`), ใส่เลขพัสดุ และลบคำสั่งซื้อ (คืนสต็อกอัตโนมัติหากสถานะยังเป็น `PENDING` หรือ `PAID`)
  - แท็บ "ตรวจสต็อกสูญหาย" สำหรับบันทึกของหาย/เสียหายพร้อมปรับลดสต็อก และลบรายการย้อนหลังได้ (คืนสต็อกกลับเข้าคลังอัตโนมัติ)
  - แจ้งเตือนออเดอร์ใหม่ทุก 30 วินาทีขณะเปิดหน้า Admin

6. การปิดและเปิดโปรเจกต์ในครั้งถัดไป
-----------------------------------
- หยุด Backend / Frontend : กด `Ctrl + C` ในหน้าต่าง PowerShell นั้นๆ
- หยุดฐานข้อมูล (เก็บข้อมูลไว้) : `docker compose down`
- เปิดใช้งานใหม่ในวันถัดไป :
  1. เปิด Docker Desktop
  2. `cd E:\E-com-For-me` แล้วรัน `docker compose up -d`
  3. แท็บที่ 1: `cd E:\E-com-For-me\backend` แล้วรัน `npm run dev`
  4. แท็บที่ 2: `cd E:\E-com-For-me\frontend` แล้วรัน `npm run dev`

*คำเตือน*: ห้ามรัน `docker compose down -v` ถ้ายังต้องการเก็บข้อมูลในฐานข้อมูล เพราะ `-v` จะลบข้อมูลทั้งหมด!

7. ล้างคำสั่งซื้อทดสอบด้วย SQL (สำหรับเคลียร์ข้อมูลก่อนพรีเซนต์)
----------------------------------------------------------------
1. เข้าสู่ PostgreSQL CLI:
    docker exec -it streetwear_postgres psql -U admin -d streetwear_postgres
2. ล้างออเดอร์ทั้งหมด + รีเซ็ตเลข ID กลับไปเริ่มที่ 1:
    TRUNCATE TABLE "OrderItem", "Order" RESTART IDENTITY CASCADE;
3. หรือลบเฉพาะออเดอร์หมายเลข 7:
    DELETE FROM "OrderItem" WHERE order_id = 7;
    DELETE FROM "Order" WHERE id = 7;
4. ตรวจสอบและออก:
    SELECT * FROM "Order";
    \q

8. แก้ปัญหาเบื้องต้น
------------------
- `docker compose` ใช้ไม่ได้ : ตรวจสอบว่าเปิดโปรแกรม Docker Desktop แล้ว และรันคำสั่งในโฟลเดอร์ที่มี `docker-compose.yml`
- พอร์ต 5433 ถูกใช้งาน : ปิดโปรแกรมอื่นที่ใช้พอร์ต 5433 หรือแก้พอร์ตใน `docker-compose.yml` และ `DATABASE_URL` ให้ตรงกัน
- Backend ต่อฐานข้อมูลไม่ได้ : เช็ก `docker compose ps` และตรวจสอบ `DATABASE_URL` ใน `backend\.env`
- Backend แจ้งขาด `ADMIN_USERNAME` / `ADMIN_PASSWORD` / `JWT_SECRET` : เพิ่มค่าให้ครบใน `backend\.env` แล้วรัน `npm run dev` ใหม่
- หน้าเว็บขึ้นข้อมูลไม่โหลด : ตรวจสอบว่า Backend ยังเปิดทำงานอยู่ที่พอร์ต 5000

9. เช็กลิสต์สำหรับผู้รับช่วงต่อโปรเจกต์ (Handover Checklist)
-------------------------------------------------------------
1. **ตั้งค่าก่อนใช้งานจริง:**
   - เปลี่ยน `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `JWT_SECRET` ใน `backend\.env` เป็นค่าที่ปลอดภัย
   - นำรูป QR Code รับเงินจริงของร้านมาวางแทนไฟล์ `frontend\public\pea-promptpay-qr.jpg`
   - ล้างข้อมูลออเดอร์ทดสอบตามหัวข้อที่ 7 ก่อนเปิดรับออเดอร์จริง
2. **สิ่งที่สามารถพัฒนาต่อยอดได้ในอนาคต (Optional):**
   - สต็อกแยกตามไซซ์ (ปัจจุบัน `Product.stock_quantity` เก็บเป็นสต็อกรวมของสินค้าชิ้นนั้น)
   - ระบบค่าจัดส่ง / โปรโมชันส่งฟรี และโค้ดส่วนลดในหน้า Checkout
   - อัปโหลดรูปสินค้าจากเครื่องโดยตรงในหน้า Admin (ปัจจุบันใช้การวาง URL รูปภาพ)
   - เพิ่มช่องทางติดต่อร้าน (LINE OA / IG) และหน้านโยบายการเปลี่ยนไซซ์/คืนสินค้าใน Footer

10. วิธี Export ข้อมูลและส่งต่อผ่าน GitHub (สำหรับผู้ส่งโปรเจกต์)
-----------------------------------------------------------------
1. เปิด Docker Desktop และฐานข้อมูล (`docker compose up -d`) จากนั้น Export ฐานข้อมูลล่าสุด
   ลงไฟล์ `backend\database_backup.sql` (ใช้ `cmd /c` เพื่อให้ได้ UTF-8 ที่ `psql` อ่านได้ถูกต้อง):
    cd E:\E-com-For-me
    cmd /c "docker exec streetwear_postgres pg_dump -U admin -d streetwear_postgres --clean --if-exists > backend\database_backup.sql"
2. สิ่งที่จะตามขึ้น GitHub: โค้ดทั้งหมด, `docker-compose.yml`, รูปใน `frontend\public\`,
   และไฟล์ `backend\database_backup.sql` (ข้อมูลในฐานข้อมูลทั้งหมด)
3. สิ่งที่ "ไม่ตามขึ้น GitHub" (ติด `.gitignore`):
   - `backend\.env` (รหัสผ่าน DB, บัญชี Admin, `JWT_SECRET`) -> ให้ส่งไฟล์นี้แยกทางแชทส่วนตัว
     หรือให้ผู้รับสร้างจาก `backend\.env.example` ตามหัวข้อที่ 3 (ขั้นที่ 2)
   - Docker volume (`postgres_data`) -> ผู้รับจะได้ข้อมูลกลับมาครบ 100% เมื่อรันคำสั่ง Import
     `backend\database_backup.sql` ตามหัวข้อที่ 3 (ขั้นที่ 3 วิธี A)
4. ตรวจสอบและ Push ขึ้น GitHub:
    git add .
    git status
    git commit -m "Update features, docs, and latest database backup"
    git push
