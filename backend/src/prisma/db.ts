/**
 * backend/src/prisma/db.ts
 * ตัวเชื่อมต่อ PostgreSQL ผ่าน @prisma/orm-postgres โดยโหลด schema จาก contract.json และ DATABASE_URL ใน .env
 */
import 'dotenv/config';
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { Contract } from './contract.d.js';
import contractJson from './contract.json' with { type: 'json' };

export const contract = contractFromJson<Contract>(contractJson);

export const db = postgres({
  contract,
  url: process.env['DATABASE_URL']!,
});
