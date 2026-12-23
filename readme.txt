คู่มือเริ่มต้นโปรเจกต์ร้านค้าออนไลน์ Black Streetwear
========================================================

เอกสารนี้อธิบายวิธีเตรียมเครื่องและเปิดโปรเจกต์บน Windows สำหรับผู้เริ่มต้น
ตัวโปรเจกต์มี 3 ส่วน:
- Frontend: หน้าเว็บร้านค้าและหน้า Admin (React + Vite)
- Backend: API สำหรับสินค้า คำสั่งซื้อ และ Admin (Node.js + Express)
- Database: PostgreSQL ใน Docker

ไฟล์และโฟลเดอร์สำคัญ
--------------------
- docker-compose.yml: ตั้งค่า PostgreSQL container
- backend/src/index.ts: จุดเริ่มต้น API
- backend/src/prisma/contract.prisma: โครงสร้างตารางฐานข้อมูล
- backend/.env: ค่าลับและที่อยู่ฐานข้อมูล (ห้ามแชร์หรือ commit)
- frontend/src/App.jsx: หน้าหลักของเว็บ

สิ่งที่ต้องติดตั้งก่อน
----------------------
1. Docker Desktop และเปิดโปรแกรมทิ้งไว้
2. Node.js รุ่น 22 LTS (ติดตั้ง npm มาพร้อมกัน)
3. PowerShell สำหรับพิมพ์คำสั่ง
4. พื้นที่ว่างและอินเทอร์เน็ตสำหรับดาวน์โหลด dependencies และ Docker image

ตรวจสอบว่าติดตั้งแล้วโดยเปิด PowerShell แล้วพิมพ์:
    node --version
    npm --version
    docker --version
    docker compose version

วิธีเริ่มโปรเจกต์ครั้งแรก
-------------------------
ทุกคำสั่งต่อไปนี้ใช้ PowerShell บน Windows

ขั้นที่ 1: เปิดฐานข้อมูล
1. เปิด PowerShell ที่โฟลเดอร์หลักของโปรเจกต์:
    cd E:\E-ComProject
2. สั่งเปิด PostgreSQL:
    docker compose up -d
3. ตรวจสอบสถานะ:
    docker compose ps

Compose สร้าง container ชื่อ streetwear_postgres โดยรับการเชื่อมต่อจากเครื่อง
ที่ localhost:5433 และส่งต่อไปยังพอร์ต 5432 ภายใน container
ข้อมูลฐานข้อมูลเก็บใน Docker volume ชื่อ postgres_data จึงยังอยู่แม้หยุด container

ขั้นที่ 2: ตั้งค่า Backend
1. เปิด PowerShell อีกหน้าต่าง:
    cd E:\E-ComProject\backend
2. สร้างไฟล์ตั้งค่าจากตัวอย่าง (ทำครั้งแรกครั้งเดียว):
    Copy-Item .env.example .env
3. เปิด backend\.env ด้วย VS Code หรือ Notepad แล้วกำหนดค่าอย่างน้อย:
    DATABASE_URL="postgresql://admin:password123@localhost:5433/streetwear_postgres"
    PORT=5000
    ADMIN_USERNAME=ชื่อผู้ใช้แอดมินที่คุณเลือก
    ADMIN_PASSWORD=รหัสผ่านแอดมินที่คุณเลือก
    JWT_SECRET=ข้อความสุ่มยาวและคาดเดายาก

เปลี่ยนรหัสผ่านและ JWT_SECRET ก่อนใช้งานจริง และอย่าส่งไฟล์ .env ให้ผู้อื่น
หรือบันทึกลง Git

ติดตั้งแพ็กเกจและเตรียมตารางฐานข้อมูล:
    npm install
    npx prisma db init --no-advance-ref

คำสั่ง db init ใช้สร้างโครงสร้างที่ยังไม่มีตาม backend\src\prisma\contract.prisma
ให้ทำกับฐานข้อมูลว่างหรือฐานข้อมูลที่ตรวจสอบแล้วเท่านั้น ถ้ามีข้อมูลเดิม
อย่าลบหรือสั่งอัปเดต schema โดยไม่สำรองข้อมูลก่อน

หมายเหตุเรื่องรุ่น PostgreSQL:
docker-compose.yml ใช้ postgres:16-alpine แต่ backend\prisma.config.ts
ประกาศความสามารถ postgres18 ไว้ หากคำสั่งเตรียม schema แจ้งว่ารุ่น PostgreSQL
ไม่รองรับ ให้หยุดก่อน อย่าเปลี่ยนรุ่น image ทันทีหากมีข้อมูลเดิมใน volume
เพราะข้อมูลของ PostgreSQL ต่างรุ่นอาจใช้ร่วมกันไม่ได้ ต้องให้ผู้ดูแลโปรเจกต์
เลือกและยืนยันรุ่นฐานข้อมูลให้ตรงกันก่อน

ขั้นที่ 3: เปิด Backend
ในหน้าต่าง PowerShell ที่ backend ให้รัน:
    npm run dev
เมื่อสำเร็จ API จะแสดงที่:
    http://localhost:5000
อย่าปิดหน้าต่างนี้ระหว่างใช้งานเว็บ

ขั้นที่ 4: เปิด Frontend
เปิด PowerShell หน้าต่างที่สาม:
    cd E:\E-ComProject\frontend
    npm install
    npm run dev
เปิด URL ที่ Vite แสดงในหน้าต่าง โดยปกติคือ:
    http://localhost:5173
Frontend ติดต่อ Backend ที่ http://localhost:5000/api เป็นค่าเริ่มต้น
ถ้า Backend ใช้ URL อื่น ให้สร้าง frontend\.env แล้วกำหนด:
    VITE_API_URL=http://localhost:5000/api

การใช้งาน
---------
- หน้าร้าน: เปิด URL ของ Frontend ที่ Vite แสดง
- หน้า Admin: เปิด URL ของ Frontend ตามด้วย /admin เช่น
  http://localhost:5173/admin
- เข้าระบบ Admin ด้วย ADMIN_USERNAME และ ADMIN_PASSWORD จาก backend\.env
- หากฐานข้อมูลยังไม่มีสินค้า ให้เพิ่มหมวดหมู่/สินค้าในหน้า Admin
- หน้า Admin เพิ่มหมวดหมู่ใหม่ได้ หมวดเริ่มต้นที่ระบบเตรียมไว้คือ Shoes,
  Jacket และ Bodysuit (รองเท้าใช้ไซส์ EU 36-45)
- รูปสินค้าใช้ URL ในช่องลิงก์รูปภาพ ไม่ได้อัปโหลดไฟล์ผ่าน Multer
- การชำระเงิน QR ใช้ภาพ frontend\public\pea-promptpay-qr.jpg
- QR ในภาพเป็น QR คงที่ ไม่ได้ใส่ยอดของแต่ละออเดอร์ให้เอง ผู้ซื้อจึงต้อง
  กรอกยอดที่หน้าเว็บแสดงในแอปธนาคาร และตรวจชื่อผู้รับก่อนยืนยันการโอน
- หลังสร้างออเดอร์ QR ลูกค้าชำระและกดยืนยันในหน้า QR ภายใน 240 วินาที
  จากนั้น Admin ตรวจยอดและเปลี่ยนสถานะเป็น PAID ภายใน 35 วัน
- ระบบไม่รับหรือจัดเก็บไฟล์สลิป ลูกค้ากดยืนยันหลังชำระเงิน และ Admin
  ตรวจสอบยอดจากช่องทางรับชำระก่อนยืนยันคำสั่งซื้อ
- ถ้าลูกค้าไม่กดยืนยันใน 240 วินาที หรือ Admin ไม่ตรวจภายใน 35 วัน
  ระบบยกเลิกออเดอร์ คืนสต็อก และแสดงเหตุผลการยกเลิกแก่ลูกค้าและ Admin
- แท็บ “ตรวจสต็อกสูญหาย” ใน Admin ใช้บันทึกของหาย/เสียหายพร้อมเหตุผล
  และปรับลดสต็อก ส่วนพัสดุที่สูญหายให้เปลี่ยนสถานะออเดอร์เป็น LOST หลัง SHIPPED
- การแจ้งเตือนจะแสดงเป็น Toast และเก็บไว้ในศูนย์แจ้งเตือนภายในเว็บไซต์
- หน้า Admin ตรวจออเดอร์ใหม่ทุก 30 วินาทีขณะเปิดหน้า และจำออเดอร์ที่เห็นแล้ว
  ในเบราว์เซอร์นี้ เพื่อแจ้งออเดอร์ใหม่โดยไม่แจ้งซ้ำ
- ระบบอัปเดตสถานะออเดอร์ขณะเปิดหน้าเว็บ การยกเลิกอัตโนมัติฝั่ง Server ยังทำงาน
  แม้ปิดหน้าเว็บ และจะแสดงเหตุผลเมื่อเปิดหน้าเว็บหรือเข้าดูคำสั่งซื้อภายหลัง

ปิดและเปิดโปรเจกต์ภายหลัง
--------------------------
- หยุด Backend และ Frontend: กด Ctrl+C ในแต่ละหน้าต่าง PowerShell
- หยุด PostgreSQL แต่เก็บข้อมูลไว้:
    cd E:\E-ComProject
    docker compose down
- เปิด PostgreSQL ใหม่:
    docker compose up -d

ห้ามใช้คำสั่งต่อไปนี้ถ้ายังต้องการเก็บข้อมูล เพราะจะลบฐานข้อมูลใน volume:
    docker compose down -v

ล้างคำสั่งซื้อทดสอบด้วยตนเอง (ขั้นสูง)
--------------------------------------
คำสั่ง SQL ด้านล่างลบข้อมูลจริงและย้อนกลับไม่ได้ ควรสำรองข้อมูลก่อน
และใช้เฉพาะฐานข้อมูลทดสอบที่ยืนยันแล้วเท่านั้น

1. เชื่อมต่อฐานข้อมูลจาก PowerShell:
    docker exec -it streetwear_postgres psql -U admin -d streetwear_postgres

2. ล้างออเดอร์ทั้งหมดและเริ่มเลข ID ใหม่:
    TRUNCATE TABLE "OrderItem", "Order" RESTART IDENTITY CASCADE;

   คำสั่งนี้ลบออเดอร์ทั้งหมด ห้ามใช้หากต้องการเก็บประวัติการสั่งซื้อ

3. หรือลบเฉพาะออเดอร์หมายเลข 7:
    DELETE FROM "OrderItem" WHERE order_id = 7;
    DELETE FROM "Order" WHERE id = 7;

4. ตรวจสอบและออกจาก psql:
    SELECT * FROM "Order";
    \q

แก้ปัญหาเบื้องต้น
-----------------
- docker compose ใช้ไม่ได้: เปิด Docker Desktop แล้วรอให้พร้อม จากนั้นตรวจ
  ว่ารันคำสั่งจาก E:\E-ComProject ซึ่งมี docker-compose.yml
- พอร์ต 5433 ถูกใช้งาน: ปิดโปรแกรมที่ใช้พอร์ตนั้น หรือให้ผู้ดูแลแก้ทั้ง
  docker-compose.yml และ DATABASE_URL ให้ตรงกัน
- Backend ต่อฐานข้อมูลไม่ได้: ตรวจว่า container ทำงานด้วย docker compose ps
  และตรวจ DATABASE_URL ใน backend\.env
- Backend บอกว่าขาด ADMIN_USERNAME / ADMIN_PASSWORD / JWT_SECRET:
  กำหนดตัวแปรเหล่านี้ใน backend\.env แล้วเริ่ม Backend ใหม่
- หน้าเว็บเรียก API ไม่ได้: ตรวจว่า Backend ยังทำงานที่พอร์ต 5000
- ห้ามส่งเนื้อหา .env หรือรหัสผ่านมาในแชต/ภาพหน้าจอ

=========================================ข้อมูลสำคัญ====================================

1. docker compose up -d

2.เปิด Backend (ใน Terminal แท็บที่ 1):
ไปที่ไฟล์ที่อยู่ของ backend โดยผ่าน Terminal ของ Vscode
ตัวอย่าง cd E:\E-ComProject\backend (cd ไดร์ฟที่ File อยู่ \ตำแหน่งโฟลเดอร์\backend)
npm run dev
รอจนกว่าจะขึ้น port (5000)

3.เปิด Frontend (ใน Terminal แท็บที่ 2):
ไปที่ไฟล์ที่อยู่ของ backend โดยผ่าน Terminal ของ Vscode
ตัวอย่าง cd E:\E-ComProject\backend (cd ไดร์ฟที่ File อยู่ \ตำแหน่งโฟลเดอร์\frontend)
cd E:\E-ComProject\frontend
npm run dev
ถ้าผ่านสามารถไปดูหน้าเว็บที่ 5173

1. เข้าไปในฐานข้อมูลก่อน

รันคำสั่งนี้ใน Terminal PowerShell:

docker exec -it streetwear_postgres psql -U admin -d streetwear_postgres

2. เลือกวิธีลบตามที่ต้องการ

แบบที่ 1: ล้างออเดอร์ทดสอบทั้งหมด + รีเซ็ตเลข Order ID กลับไปเริ่มที่ 1 (แนะนำถ้าจะเคลียร์ข้อมูลก่อนพรีเซนต์งาน)

TRUNCATE TABLE "OrderItem", "Order" RESTART IDENTITY CASCADE;
(ใช้คำสั่งนี้แล้วต้องลบ "OrderItem" คู่กับ "Order" เสมอ เพราะผูกกันอยู่)

แบบที่ 2: ลบเฉพาะบางออเดอร์ (เช่น ลบแค่ออเดอร์ทดสอบเลข #7)

DELETE FROM "OrderItem" WHERE order_id = 7;
DELETE FROM "Order" WHERE id = 7;

3. เช็กผลลัพธ์และออกจากฐานข้อมูล

SELECT * FROM "Order";
\q