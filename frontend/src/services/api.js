/**
 * frontend/src/services/api.js
 * ตัวกลางเรียก Backend API ด้วย Axios (ค่าเริ่มต้น http://localhost:5000/api หรือ VITE_API_URL)
 * และแนบ JWT Token ของ Admin จาก localStorage ไปใน Header Authorization อัตโนมัติ
 */
import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
});

// แนบ JWT Token ของ Admin ไปกับทุก Request โดยอัตโนมัติ (ถ้าล็อกอินอยู่)
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('admin_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default api;
