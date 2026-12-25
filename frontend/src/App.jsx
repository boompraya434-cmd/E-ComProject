/**
 * frontend/src/App.jsx
 * หน้าหลักของร้านค้า VOID® Streetwear (React)
 * - หน้าร้านค้า (store): Editorial Hero, ค้นหาสินค้า (Pill Search + Drawer), เมนูหมวดหมู่ (Product Dropdown & Tabs),
 *   การ์ดสินค้า 3:4, Quick Add ไซส์, Quick View, ถุงช้อปปิ้ง (Bag Drawer), ชำระเงิน QR PromptPay (จับเวลา 240 วินาที) / COD
 * - รายการโปรด (wishlist): บันทึกสินค้าที่กดหัวใจลง localStorage และเปิดดู/หยิบใส่ถุงได้
 * - การสั่งซื้อของคุณ (orders): ติดตามสถานะคำสั่งซื้อและเลขพัสดุจากเบราว์เซอร์นี้
 * - ระบบหลังบ้าน (admin / /#/admin): ล็อกอิน JWT, จัดการสินค้า/หมวดหมู่, ตรวจออเดอร์, บันทึกสต็อกสูญหาย, แจ้งเตือนเรียลไทม์
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import api from './services/api';
import {
  isSfxEnabled,
  setSfxEnabled,
  playHoverTick,
  playClick,
  playThemeToggle,
  playAddToBag,
  playDrawerWhoosh,
  playErrorTone,
} from './utils/sfx';
import './App.css';

const CART_STORAGE_KEY = 'void_streetwear_cart_v1';
const WISHLIST_STORAGE_KEY = 'void_streetwear_wishlist_v1';
const THEME_STORAGE_KEY = 'void_streetwear_theme_v1';
const MY_ORDERS_STORAGE_KEY = 'void_streetwear_my_orders_v1';
const QR_CANCEL_NOTIFICATION_STORAGE_KEY = 'void_streetwear_qr_cancel_notifications_v1';
const APP_NOTIFICATIONS_STORAGE_KEY = 'void_streetwear_app_notifications_v1';
const ADMIN_SEEN_ORDER_IDS_STORAGE_KEY = 'void_streetwear_admin_seen_order_ids_v1';
const QR_PAYMENT_TIMEOUT_MS = 240 * 1000;
const PROMPTPAY_QR_IMAGE = '/pea-promptpay-qr.jpg';
const PROMPTPAY_RECIPIENT_NAME = 'น.ส. พัชรินทร์ ศรีชมชื่น';

// ตารางขนาดสำหรับแสดงบน Quick Add, Quick View และในตะกร้า (BAG)
const SIZE_MEASUREMENT_MAP = {
  S: 'รอบอก 42" ยาว 27"',
  M: 'รอบอก 44" ยาว 28"',
  L: 'รอบอก 46" ยาว 29"',
  XL: 'รอบอก 48" ยาว 30"',
  '2XL': 'รอบอก 50" ยาว 31"',
  28: 'รอบเอว 28–29" ยาว 39"',
  30: 'รอบเอว 30–31" ยาว 40"',
  32: 'รอบเอว 32–33" ยาว 41"',
  34: 'รอบเอว 34–35" ยาว 41.5"',
  36: 'รอบเอว 36–37" ยาว 42"',
  FREE: 'Free Size (ปรับขนาดได้)',
  'EU 36': 'รองเท้า EU 36',
  'EU 37': 'รองเท้า EU 37',
  'EU 38': 'รองเท้า EU 38',
  'EU 39': 'รองเท้า EU 39',
  'EU 40': 'รองเท้า EU 40',
  'EU 41': 'รองเท้า EU 41',
  'EU 42': 'รองเท้า EU 42',
  'EU 43': 'รองเท้า EU 43',
  'EU 44': 'รองเท้า EU 44',
  'EU 45': 'รองเท้า EU 45',
};

const SIZE_SHORT_LABEL = {
  S: 'รอบอก 42"',
  M: 'รอบอก 44"',
  L: 'รอบอก 46"',
  XL: 'รอบอก 48"',
  '2XL': 'รอบอก 50"',
  28: 'รอบเอว 28–29"',
  30: 'รอบเอว 30–31"',
  32: 'รอบเอว 32–33"',
  34: 'รอบเอว 34–35"',
  36: 'รอบเอว 36–37"',
  FREE: 'Free Size',
  'EU 36': 'EU 36',
  'EU 37': 'EU 37',
  'EU 38': 'EU 38',
  'EU 39': 'EU 39',
  'EU 40': 'EU 40',
  'EU 41': 'EU 41',
  'EU 42': 'EU 42',
  'EU 43': 'EU 43',
  'EU 44': 'EU 44',
  'EU 45': 'EU 45',
};

const getSizeMeasurement = (size) => SIZE_MEASUREMENT_MAP[String(size).toUpperCase()] || '';
const getSizeShortLabel = (size) => SIZE_SHORT_LABEL[String(size).toUpperCase()] || '';

const getProductImages = (imageUrl) => {
  if (!imageUrl) return [];
  return String(imageUrl)
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);
};

// รองรับทั้ง /admin, /Admin และ /#/admin (กัน 404 บนเครื่องที่ไม่ได้ตั้ง SPA fallback)
const isAdminRoute = () => {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  const hash = window.location.hash.replace(/\/+$/, '').toLowerCase();
  return path === '/admin' || hash === '#/admin';
};

// ไอคอนเส้นคมมินิมอล
const IconSearch = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="square">
    <circle cx="11" cy="11" r="7" />
    <line x1="20" y1="20" x2="16.2" y2="16.2" />
  </svg>
);

const IconBag = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="square">
    <path d="M5 8h14l1 13H4L5 8z" />
    <path d="M9 8V6a3 3 0 0 1 6 0v2" />
  </svg>
);

const IconClose = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="square">
    <line x1="5" y1="5" x2="19" y2="19" />
    <line x1="19" y1="5" x2="5" y2="19" />
  </svg>
);

const IconHeart = ({ filled = false, size = 18 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
  </svg>
);

const IconSun = ({ size = 16, strokeWidth = 2 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="4.2" />
    <line x1="12" y1="2.4" x2="12" y2="5" />
    <line x1="12" y1="19" x2="12" y2="21.6" />
    <line x1="4.8" y1="4.8" x2="6.6" y2="6.6" />
    <line x1="17.4" y1="17.4" x2="19.2" y2="19.2" />
    <line x1="2.4" y1="12" x2="5" y2="12" />
    <line x1="19" y1="12" x2="21.6" y2="12" />
    <line x1="4.8" y1="19.2" x2="6.6" y2="17.4" />
    <line x1="17.4" y1="6.6" x2="19.2" y2="4.8" />
  </svg>
);

const IconMoon = ({ size = 15, strokeWidth = 2 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
  </svg>
);

const IconSound = ({ on }) => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    {on ? (
      <>
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
      </>
    ) : (
      <>
        <line x1="22" y1="9" x2="16" y2="15" />
        <line x1="16" y1="9" x2="22" y2="15" />
      </>
    )}
  </svg>
);

const IconChevron = ({ open }) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="square"
    style={{
      transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
      transition: 'transform 0.22s ease',
      flexShrink: 0,
    }}
  >
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

const IconTrash = ({ size = 15 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6" />
    <path d="M14 11v6" />
    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
  </svg>
);

const IconEye = ({ open = false, size = 16 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {open ? (
      <>
        <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20C5 20 1 12 1 12a21.77 21.77 0 0 1 5.06-6.94" />
        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a21.8 21.8 0 0 1-2.16 3.19" />
        <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
        <line x1="1" y1="1" x2="23" y2="23" />
      </>
    ) : (
      <>
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
        <circle cx="12" cy="12" r="3" />
      </>
    )}
  </svg>
);

function App() {
  // ธีม Light / Dark (จำค่าใน localStorage และอิงตามธีมเครื่องเป็นค่าเริ่มต้น)
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore storage errors
    }
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  });

  // เปิดหน้า admin เฉพาะเมื่อเข้า /admin หรือ /#/admin เท่านั้น
  const [view, setView] = useState(() => (isAdminRoute() ? 'admin' : 'store')); // 'store' | 'orders' | 'admin'
  const [adminTab, setAdminTab] = useState('products');
  const adminOrderStatesRef = useRef(new Map());
  const adminSeenOrderIdsRef = useRef(null);

  // Search & Product nav dropdown
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isProductMenuOpen, setIsProductMenuOpen] = useState(false);
  const productMenuRef = useRef(null);

  // รายการโปรด (Wishlist)
  const [wishlistIds, setWishlistIds] = useState(() => {
    try {
      const saved = localStorage.getItem(WISHLIST_STORAGE_KEY);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  });

  // Quick View / Product Detail modal & Campaign Lookbook modal
  const [quickViewProduct, setQuickViewProduct] = useState(null);
  const [quickViewAngle, setQuickViewAngle] = useState(0);
  const [quickViewSize, setQuickViewSize] = useState('');
  const [isLookbookOpen, setIsLookbookOpen] = useState(false);
  const [lookbookSizes, setLookbookSizes] = useState({});

  // State สำหรับ Admin login
  const [adminToken, setAdminToken] = useState(() => localStorage.getItem('admin_token') || '');
  const [adminUser, setAdminUser] = useState('');
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [orders, setOrders] = useState([]);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [copiedOrderId, setCopiedOrderId] = useState(null);

  // รูปสลิปฝั่ง Admin (JWT Protected Blob URL)
  const [adminSlipUrl, setAdminSlipUrl] = useState('');
  const [adminSlipLoading, setAdminSlipLoading] = useState(false);
  const [adminSlipError, setAdminSlipError] = useState('');

  // ตัวกรองและค้นหาออเดอร์ + สินค้า (Storefront & Admin)
  const [productSort, setProductSort] = useState('default');
  const [hideOutOfStock, setHideOutOfStock] = useState(false);
  const [adminProductSort, setAdminProductSort] = useState('default');
  const [adminProductStockFilter, setAdminProductStockFilter] = useState('ALL');
  const [orderFilter, setOrderFilter] = useState('ALL');
  const [orderSearch, setOrderSearch] = useState('');
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [categoryName, setCategoryName] = useState('');
  const [categorySaving, setCategorySaving] = useState(false);
  const [inventoryLosses, setInventoryLosses] = useState([]);
  const [inventoryLossesLoading, setInventoryLossesLoading] = useState(false);
  const [lossProductId, setLossProductId] = useState('');
  const [lossQuantity, setLossQuantity] = useState('');
  const [lossReason, setLossReason] = useState('');
  const [lossSaving, setLossSaving] = useState(false);

  // ช่องกรอกบริษัทขนส่ง / เลขพัสดุใน Modal (Admin)
  const [trackingCarrierInput, setTrackingCarrierInput] = useState('');
  const [trackingNumberInput, setTrackingNumberInput] = useState('');
  const [trackingSaving, setTrackingSaving] = useState(false);

  // หน้า "การสั่งซื้อของคุณ" (เก็บเฉพาะอ้างอิงออเดอร์ที่สั่งจากเบราว์เซอร์นี้)
  const [myOrderRefs, setMyOrderRefs] = useState(() => {
    try {
      const saved = localStorage.getItem(MY_ORDERS_STORAGE_KEY);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [myOrdersData, setMyOrdersData] = useState([]);
  const [myOrdersLoading, setMyOrdersLoading] = useState(false);
  const [expandedMyOrderId, setExpandedMyOrderId] = useState(null);
  const [copiedTrackingId, setCopiedTrackingId] = useState(null);

  // ฟอร์มยืนยันเพื่อดึงออเดอร์ของตัวเองกรณีเปลี่ยนเครื่องหรือล้างเบราว์เซอร์
  const [showVerifyOrderForm, setShowVerifyOrderForm] = useState(false);
  const [trackOrderId, setTrackOrderId] = useState('');
  const [trackPhone, setTrackPhone] = useState('');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState('');

  const [selectedCategory, setSelectedCategory] = useState('all');
  const [search, setSearch] = useState('');

  // ตะกร้าสินค้า
  const [cart, setCart] = useState(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [selectedSizes, setSelectedSizes] = useState({});
  const [cardHoverSize, setCardHoverSize] = useState({});
  const [hoverAngle, setHoverAngle] = useState({});
  const [isSizeChartOpen, setIsSizeChartOpen] = useState(false);
  const [isApiOpen, setIsApiOpen] = useState(false);
  const [sfxOn, setSfxOn] = useState(() => isSfxEnabled());
  const [toast, setToast] = useState(null);
  const [isNotificationCenterOpen, setIsNotificationCenterOpen] = useState(false);
  const notificationCenterOpenRef = useRef(false);
  const [appNotifications, setAppNotifications] = useState(() => {
    try {
      const saved = localStorage.getItem(APP_NOTIFICATIONS_STORAGE_KEY);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed.slice(0, 50) : [];
    } catch (error) {
      console.error('อ่านรายการแจ้งเตือนไม่สำเร็จ:', error);
      return [];
    }
  });
  const appNotificationIdsRef = useRef(new Set(appNotifications.map((item) => item.id)));

  const showToast = useCallback((message, type = 'success') => {
    if (type === 'error') {
      playErrorTone();
    }
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3000);
  }, []);

  const pushAppNotification = useCallback((id, title, body, type = 'success') => {
    if (appNotificationIdsRef.current.has(id)) return;
    appNotificationIdsRef.current.add(id);
    setAppNotifications((previous) =>
      [{
        id,
        title,
        body,
        type,
        createdAt: new Date().toISOString(),
        read: notificationCenterOpenRef.current,
      }, ...previous].slice(0, 50)
    );
    showToast(`${title}: ${body}`, type === 'error' ? 'error' : 'success');
  }, [showToast]);

  const toggleNotificationCenter = () => {
    const opening = !isNotificationCenterOpen;
    notificationCenterOpenRef.current = opening;
    setIsNotificationCenterOpen(opening);
    if (opening) {
      setAppNotifications((previous) =>
        previous.map((notification) => ({ ...notification, read: true }))
      );
    }
  };

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // ฟอร์มสั่งซื้อ
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [checkoutStep, setCheckoutStep] = useState('details');
  const [paymentMethod, setPaymentMethod] = useState('COD');

  // หน้าต่างจ่ายเงิน QR PromptPay + แนบสลิป (Base64 ไม่ใช้ multer)
  const [paymentModal, setPaymentModal] = useState(null);
  const [paymentNow, setPaymentNow] = useState(() => Date.now());
  const [paymentConfirming, setPaymentConfirming] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [slipPreviewData, setSlipPreviewData] = useState('');
  const [slipFileName, setSlipFileName] = useState('');
  const [slipProcessing, setSlipProcessing] = useState(false);

  // ฟอร์มเพิ่ม/แก้ไขสินค้า (Admin)
  const [editingId, setEditingId] = useState(null);
  const [prodName, setProdName] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodStock, setProdStock] = useState('');
  const [prodCat, setProdCat] = useState('');
  const [prodImg, setProdImg] = useState('');
  const [prodDesc, setProdDesc] = useState('');

  // อัปเดต attribute data-theme บน <html> และบันทึกลง localStorage
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  // ซิงค์รายการออเดอร์ของลูกค้าลง localStorage
  useEffect(() => {
    try {
      localStorage.setItem(MY_ORDERS_STORAGE_KEY, JSON.stringify(myOrderRefs));
    } catch {
      // ignore storage errors
    }
  }, [myOrderRefs]);

  useEffect(() => {
    try {
      localStorage.setItem(APP_NOTIFICATIONS_STORAGE_KEY, JSON.stringify(appNotifications));
    } catch (error) {
      console.error('บันทึกรายการแจ้งเตือนไม่สำเร็จ:', error);
    }
  }, [appNotifications]);

  useEffect(() => {
    let active = true;
    const timers = new Set();
    let notifiedOrderEvents = new Set();
    try {
      const saved = localStorage.getItem(QR_CANCEL_NOTIFICATION_STORAGE_KEY);
      const parsed = saved ? JSON.parse(saved) : [];
      if (Array.isArray(parsed)) notifiedOrderEvents = new Set(parsed.map(String));
    } catch (error) {
      console.error('อ่านสถานะการแจ้งเตือนออเดอร์ไม่สำเร็จ:', error);
    }

    const scheduleCheck = (orderRef, delay) => {
      const timer = window.setTimeout(() => {
        timers.delete(timer);
        void checkOrder(orderRef);
      }, Math.max(delay, 0));
      timers.add(timer);
    };

    const checkOrder = async (orderRef) => {
      if (!active) return;
      try {
        const res = await api.post('/orders/track', {
          order_id: orderRef.id,
          phone: orderRef.phone,
        });
        if (!active) return;

        const order = res.data.order;
        const orderId = String(order.id);
        setMyOrdersData((previous) =>
          previous.map((entry) =>
            String(entry.ref.id) === orderId ? { ...entry, order, error: '' } : entry
          )
        );
        const eventKey = `${orderId}:${order.status}`;
        if (['CANCELLED', 'PAID', 'LOST'].includes(order.status)) {
          const title =
            order.status === 'CANCELLED'
              ? `ออเดอร์ #${orderId} ถูกยกเลิก`
              : order.status === 'LOST'
                ? `พัสดุออเดอร์ #${orderId} สูญหาย`
                : `ยืนยันยอดออเดอร์ #${orderId} แล้ว`;
          const body =
            order.status === 'CANCELLED'
              ? `${order.cancel_reason || 'ยกเลิกโดยร้านค้า'} ระบบคืนสต็อกสินค้าแล้ว`
              : order.status === 'LOST'
                ? order.loss_reason || 'กรุณาติดต่อร้านค้าเพื่อติดตามพัสดุ'
                : 'Admin ยืนยันการชำระเงินแล้ว';
          if (!notifiedOrderEvents.has(eventKey)) {
            pushAppNotification(
              `customer-${eventKey}`,
              title,
              body,
              order.status === 'CANCELLED' || order.status === 'LOST' ? 'error' : 'success'
            );
            notifiedOrderEvents.add(eventKey);
            try {
              localStorage.setItem(
                QR_CANCEL_NOTIFICATION_STORAGE_KEY,
                JSON.stringify(Array.from(notifiedOrderEvents))
              );
            } catch (error) {
              console.error('บันทึกสถานะการแจ้งเตือนไม่สำเร็จ:', error);
            }
          }
        }

        if (paymentModal && String(paymentModal.orderId) === orderId) {
          setPaymentModal((prev) => {
            if (!prev || String(prev.orderId) !== orderId) return prev;
            const customerConfirmed =
              order.status === 'PENDING' && Boolean(order.customer_confirmed_at);
            const expiresAt = order.payment_expires_at || prev.expiresAt;
            const expired = ['CANCELLED', 'LOST'].includes(order.status);
            const cancelReason = order.cancel_reason || prev.cancelReason;
            const lossReason = order.loss_reason || prev.lossReason;
            if (
              prev.customerConfirmed === customerConfirmed &&
              prev.expiresAt === expiresAt &&
              prev.expired === expired &&
              prev.orderStatus === order.status &&
              prev.cancelReason === cancelReason &&
              prev.lossReason === lossReason
            ) {
              return prev;
            }
            return {
              ...prev,
              customerConfirmed,
              expiresAt,
              expired,
              orderStatus: order.status,
              cancelReason,
              lossReason,
            };
          });
        }

        if (order.status === 'PENDING') {
          const expiration = Date.parse(order.payment_expires_at || '');
          const untilExpiration = Number.isNaN(expiration) ? 30_000 : expiration - Date.now();
          scheduleCheck(orderRef, Math.max(5_000, Math.min(30_000, untilExpiration)));
        }
      } catch (error) {
        console.error(`ตรวจสอบสถานะออเดอร์ #${orderRef.id} เพื่อแจ้งเตือนไม่สำเร็จ:`, error);
        if (active) scheduleCheck(orderRef, 30_000);
      }
    };

    for (const orderRef of myOrderRefs) {
      scheduleCheck(orderRef, 0);
    }

    return () => {
      active = false;
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [myOrderRefs, paymentModal, pushAppNotification]);

  useEffect(() => {
    if (
      !paymentModal ||
      paymentModal.customerConfirmed ||
      paymentModal.orderStatus === 'PAID' ||
      paymentModal.expired
    ) return;
    const timer = window.setInterval(() => setPaymentNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [paymentModal]);

  useEffect(() => {
    const handleDocClick = (e) => {
      if (productMenuRef.current && !productMenuRef.current.contains(e.target)) {
        setIsProductMenuOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsProductMenuOpen(false);
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleDocClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleDocClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // รองรับปุ่ม Back/Forward และการพิมพ์ /admin หรือ /#/admin
  useEffect(() => {
    const syncRoute = () => {
      if (isAdminRoute()) {
        setView('admin');
        setIsCartOpen(false);
        setIsSearchOpen(false);
      } else {
        setView((prev) => (prev === 'admin' ? 'store' : prev));
      }
    };
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  const exitAdminToStore = () => {
    if (typeof window !== 'undefined') {
      const hash = window.location.hash.replace(/\/+$/, '').toLowerCase();
      const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
      if (hash === '#/admin') {
        window.history.pushState({}, '', window.location.pathname || '/');
      } else if (path === '/admin') {
        window.history.pushState({}, '', '/');
      }
    }
    setView('store');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      playThemeToggle(next === 'dark');
      return next;
    });
  };

  const toggleSfx = () => {
    const next = !sfxOn;
    setSfxOn(next);
    setSfxEnabled(next);
  };

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage errors
    }
  }, [cart]);

  const getCategoryName = (categoryId) =>
    categories.find((c) => String(c.id) === String(categoryId))?.name || '';

  const getSizeOptionsForProduct = (product) => {
    const catName = String(getCategoryName(product.category_id)).toUpperCase();
    if (catName.includes('SHOE') || catName.includes('รองเท้า')) {
      return ['EU 36', 'EU 37', 'EU 38', 'EU 39', 'EU 40', 'EU 41', 'EU 42', 'EU 43', 'EU 44', 'EU 45'];
    }
    if (catName.includes('PANTS') || catName.includes('กางเกง')) {
      return ['28', '30', '32', '34', '36'];
    }
    if (catName.includes('CAP') || catName.includes('หมวก') || catName.includes('BAG')) {
      return ['FREE'];
    }
    if (String(product.name || '').toUpperCase().includes('LIMITED')) {
      return ['S', 'M', 'L', 'XL'];
    }
    return ['S', 'M', 'L', 'XL', '2XL'];
  };

  const getDefaultSize = (product) => {
    const options = getSizeOptionsForProduct(product);
    if (options.includes('M')) return 'M';
    return options[0] || 'FREE';
  };

  const formatOrderDate = (value) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString('th-TH', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  };

  const scrollToCatalog = () => {
    if (view !== 'store') {
      setView('store');
      setTimeout(() => {
        document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
      return;
    }
    document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
  };

  const openQuickView = (product) => {
    playDrawerWhoosh(true);
    setQuickViewProduct(product);
    setQuickViewAngle(0);
    setQuickViewSize(selectedSizes[product.id] || getDefaultSize(product));
  };

  const closeQuickView = () => {
    playDrawerWhoosh(false);
    setQuickViewProduct(null);
  };

  const handleAdminAuthError = useCallback((err, fallbackMsg) => {
    if (err.response?.status === 401 || err.response?.status === 403) {
      localStorage.removeItem('admin_token');
      setAdminToken('');
      setAdminUser('');
      setOrders([]);
      setSelectedOrder(null);
      setLoginError(err.response?.data?.message || 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
      return true;
    }
    if (fallbackMsg) {
      showToast(err.response?.data?.message || fallbackMsg, 'error');
    }
    return false;
  }, [showToast]);

  const fetchData = useCallback(async () => {
    try {
      const [prodRes, catRes] = await Promise.all([
        api.get('/products'),
        api.get('/categories'),
      ]);
      setProducts(prodRes.data);
      setCategories(catRes.data);
      if (catRes.data.length > 0 && !prodCat) {
        setProdCat(catRes.data[0].id);
      }
    } catch (err) {
      console.error('โหลดข้อมูลไม่สำเร็จ:', err);
    } finally {
      setLoading(false);
    }
  }, [prodCat]);

  const fetchOrders = useCallback(async () => {
    setOrdersLoading(true);
    try {
      const res = await api.get('/orders');
      const nextOrders = res.data;
      let seenOrderIds = adminSeenOrderIdsRef.current;
      if (seenOrderIds === null) {
        try {
          const saved = localStorage.getItem(ADMIN_SEEN_ORDER_IDS_STORAGE_KEY);
          if (saved) {
            const parsed = JSON.parse(saved);
            if (!Array.isArray(parsed)) throw new Error('ข้อมูลรหัสออเดอร์ที่บันทึกไว้ไม่ถูกต้อง');
            seenOrderIds = new Set(parsed.map(String));
          } else {
            seenOrderIds = new Set(nextOrders.map((order) => String(order.id)));
          }
        } catch (error) {
          console.error('อ่านรายการออเดอร์ที่ Admin เคยเห็นไม่สำเร็จ:', error);
          seenOrderIds = new Set(nextOrders.map((order) => String(order.id)));
        }
      } else {
        seenOrderIds = new Set(seenOrderIds);
      }

      nextOrders.forEach((order) => {
        const orderId = String(order.id);
        if (!seenOrderIds.has(orderId)) {
          pushAppNotification(
            `admin-new-order-${orderId}`,
            `มีคำสั่งซื้อใหม่ #${orderId}`,
            `${order.customer_name || 'ลูกค้า'} · ยอด ฿${Number(order.total_price || 0).toLocaleString()}`
          );
          seenOrderIds.add(orderId);
        }
      });
      const persistedSeenOrderIds = Array.from(seenOrderIds);
      adminSeenOrderIdsRef.current = new Set(persistedSeenOrderIds);
      try {
        localStorage.setItem(
          ADMIN_SEEN_ORDER_IDS_STORAGE_KEY,
          JSON.stringify(persistedSeenOrderIds)
        );
      } catch (error) {
        console.error('บันทึกรายการออเดอร์ที่ Admin เคยเห็นไม่สำเร็จ:', error);
      }

      const previousStates = adminOrderStatesRef.current;
      if (previousStates.size > 0) {
        nextOrders.forEach((order) => {
          const previous = previousStates.get(String(order.id));
          let title = '';
          let body = '';
          if (order.status === 'CANCELLED' && previous?.status !== 'CANCELLED') {
            const reason = order.cancel_reason || '';
            const automatic = reason.startsWith('ลูกค้าไม่ได้กดยืนยัน') || reason.startsWith('Admin ไม่ได้ตรวจสอบ');
            title = `ออเดอร์ #${order.id} ถูกยกเลิก${automatic ? 'อัตโนมัติ' : ''}`;
            body = order.cancel_reason || 'ระบบยกเลิกออเดอร์และคืนสต็อกแล้ว';
          } else if (order.status === 'LOST' && previous?.status !== 'LOST') {
            title = `พัสดุออเดอร์ #${order.id} สูญหาย`;
            body = order.loss_reason || 'กรุณาตรวจสอบรายละเอียดออเดอร์';
          } else if (!previous?.customerConfirmed && order.customer_confirmed_at) {
            title = `ออเดอร์ #${order.id} รอ Admin ตรวจสอบ`;
            body = 'ลูกค้ายืนยันชำระเงินแล้ว';
          }

          if (title) {
            pushAppNotification(
              `admin-order-${order.id}-${order.status}-${order.customer_confirmed_at ? 'confirmed' : 'status'}`,
              title,
              body,
              order.status === 'CANCELLED' || order.status === 'LOST' ? 'error' : 'success'
            );
          }
        });
      }
      adminOrderStatesRef.current = new Map(
        nextOrders.map((order) => [
          String(order.id),
          {
            status: order.status,
            customerConfirmed: Boolean(order.customer_confirmed_at),
          },
        ])
      );
      setOrders(nextOrders);
    } catch (err) {
      handleAdminAuthError(err, 'โหลดคำสั่งซื้อไม่สำเร็จ');
    } finally {
      setOrdersLoading(false);
    }
  }, [handleAdminAuthError, pushAppNotification]);

  const fetchInventoryLosses = useCallback(async () => {
    setInventoryLossesLoading(true);
    try {
      const res = await api.get('/admin/inventory/losses');
      setInventoryLosses(res.data);
    } catch (err) {
      handleAdminAuthError(err, 'โหลดประวัติสินค้าสูญหายไม่สำเร็จ');
    } finally {
      setInventoryLossesLoading(false);
    }
  }, [handleAdminAuthError]);

  const refreshMyOrders = useCallback(async (refsOverride) => {
    const refs = refsOverride ?? myOrderRefs;
    if (refs.length === 0) {
      setMyOrdersData([]);
      return;
    }
    setMyOrdersLoading(true);
    try {
      const settled = await Promise.allSettled(
        refs.map((ref) =>
          api.post('/orders/track', {
            order_id: ref.id,
            phone: ref.phone,
          })
        )
      );

      const nextData = refs.map((ref, idx) => {
        const result = settled[idx];
        if (result.status === 'fulfilled') {
          return { ref, order: result.value.data.order, error: '' };
        }
        const err = result.reason;
        const msg =
          err?.response?.status === 404
            ? 'ไม่พบคำสั่งซื้อนี้ในฐานข้อมูลปัจจุบัน (อาจถูกลบหรือเปลี่ยนฐานข้อมูล)'
            : err?.response?.data?.message || 'ไม่สามารถดึงสถานะล่าสุดได้ชั่วคราว';
        return { ref, order: null, error: msg };
      });

      setMyOrdersData(nextData);
      if (nextData.length > 0) {
        setExpandedMyOrderId((prev) =>
          prev && nextData.some((entry) => String(entry.ref.id) === String(prev))
            ? prev
            : String(nextData[0].ref.id)
        );
      }
    } finally {
      setMyOrdersLoading(false);
    }
  }, [myOrderRefs]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetchData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchData]);

  // อัปเดตสถานะล่าสุดอัตโนมัติทุกครั้งที่เปิดหน้า "การสั่งซื้อของคุณ"
  useEffect(() => {
    if (view === 'orders') {
      const timer = window.setTimeout(() => {
        refreshMyOrders();
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [view, refreshMyOrders]);

  useEffect(() => {
    if (view !== 'admin' || !adminToken) return;
    const verifyAndLoad = async () => {
      setOrdersLoading(true);
      try {
        const meRes = await api.get('/admin/me');
        setAdminUser(meRes.data.username || 'ADMIN');
        await fetchOrders();
      } catch (err) {
        handleAdminAuthError(err);
      } finally {
        setOrdersLoading(false);
      }
    };
    verifyAndLoad();
  }, [view, adminToken, fetchOrders, handleAdminAuthError]);

  useEffect(() => {
    if (view !== 'admin' || !adminToken) return;
    const timer = window.setInterval(() => {
      void fetchOrders();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [view, adminToken, fetchOrders]);

  useEffect(() => {
    if (view === 'admin' && adminToken && adminTab === 'inventory') {
      void fetchInventoryLosses();
    }
  }, [view, adminToken, adminTab, fetchInventoryLosses]);

  useEffect(() => {
    if (
      !selectedOrder ||
      selectedOrder.payment_method !== 'QR' ||
      !selectedOrder.slip_url ||
      !adminToken
    ) {
      const timer = window.setTimeout(() => {
        setAdminSlipUrl('');
        setAdminSlipError('');
        setAdminSlipLoading(false);
      }, 0);
      return () => window.clearTimeout(timer);
    }

    let active = true;
    let objectUrl = '';
    const timer = window.setTimeout(() => {
      setAdminSlipLoading(true);
      setAdminSlipError('');
      setAdminSlipUrl('');

      api
        .get(`/orders/${selectedOrder.id}/slip`, { responseType: 'blob' })
        .then((res) => {
          if (!active) return;
          objectUrl = URL.createObjectURL(res.data);
          setAdminSlipUrl(objectUrl);
        })
        .catch((err) => {
          if (!active) return;
          if (!handleAdminAuthError(err)) {
            setAdminSlipError('โหลดรูปสลิปไม่สำเร็จ (ไฟล์อาจถูกลบหรือไม่พบในเซิร์ฟเวอร์)');
          }
        })
        .finally(() => {
          if (active) setAdminSlipLoading(false);
        });
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [selectedOrder, adminToken, handleAdminAuthError]);

  const handleAdminLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);
    try {
      const res = await api.post('/admin/login', {
        username: loginUsername,
        password: loginPassword,
      });
      localStorage.setItem('admin_token', res.data.token);
      setAdminToken(res.data.token);
      setAdminUser(res.data.username);
      setLoginPassword('');
    } catch (err) {
      setLoginError(err.response?.data?.message || 'เข้าสู่ระบบไม่สำเร็จ');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleAdminLogout = () => {
    localStorage.removeItem('admin_token');
    adminOrderStatesRef.current.clear();
    setAdminToken('');
    setAdminUser('');
    setOrders([]);
    setSelectedOrder(null);
    resetProductForm();
    setLoginPassword('');
    setLoginError('');
  };

  const resetProductForm = () => {
    setEditingId(null);
    setProdName('');
    setProdPrice('');
    setProdStock('');
    setProdImg('');
    setProdDesc('');
    if (categories.length > 0) setProdCat(categories[0].id);
  };

  const startEditProduct = (p) => {
    setEditingId(p.id);
    setProdName(p.name);
    setProdPrice(String(p.price));
    setProdStock(String(p.stock_quantity));
    setProdCat(p.category_id);
    setProdImg(p.image_url || '');
    setProdDesc(p.description || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    const payload = {
      name: prodName,
      price: Number(prodPrice),
      stock_quantity: Number(prodStock),
      category_id: prodCat,
      image_url: prodImg,
      description: prodDesc,
    };

    try {
      if (editingId) {
        await api.put(`/products/${editingId}`, payload);
        showToast('อัปเดตสินค้าสำเร็จ');
      } else {
        await api.post('/products', payload);
        showToast('เพิ่มสินค้าใหม่สำเร็จ');
      }
      resetProductForm();
      fetchData();
    } catch (err) {
      handleAdminAuthError(err, 'บันทึกสินค้าไม่สำเร็จ');
    }
  };

  const handleCreateCategory = async (e) => {
    e.preventDefault();
    const name = categoryName.trim();
    if (!name || categorySaving) return;

    setCategorySaving(true);
    try {
      const res = await api.post('/categories', { name });
      setCategoryName('');
      setProdCat(res.data.category.id);
      await fetchData();
      showToast(`เพิ่มหมวดหมู่ "${res.data.category.name}" แล้ว`);
    } catch (err) {
      handleAdminAuthError(err, 'เพิ่มหมวดหมู่ไม่สำเร็จ');
    } finally {
      setCategorySaving(false);
    }
  };

  const handleRecordInventoryLoss = async (e) => {
    e.preventDefault();
    if (lossSaving) return;

    setLossSaving(true);
    try {
      const res = await api.post('/admin/inventory/losses', {
        product_id: lossProductId,
        quantity: Number(lossQuantity),
        reason: lossReason,
      });
      setLossQuantity('');
      setLossReason('');
      await Promise.all([fetchData(), fetchInventoryLosses()]);
      showToast(res.data.message);
    } catch (err) {
      handleAdminAuthError(err, 'บันทึกสินค้าสูญหายไม่สำเร็จ');
    } finally {
      setLossSaving(false);
    }
  };

  const handleDeleteProduct = async (id, name) => {
    if (!window.confirm(`ต้องการลบสินค้า "${name}" ใช่ไหม?`)) return;
    try {
      await api.delete(`/products/${id}`);
      if (editingId === id) resetProductForm();
      fetchData();
      showToast('ลบสินค้าเรียบร้อยแล้ว');
    } catch (err) {
      handleAdminAuthError(err, 'ลบสินค้าไม่สำเร็จ');
    }
  };

  const handleDeleteOrder = async (order) => {
    const restoreNote =
      order.status === 'PENDING' || order.status === 'PAID'
        ? '\n(ระบบจะคืนสต็อกสินค้ากลับเข้าคลังให้อัตโนมัติ)'
        : '';
    if (!window.confirm(`ต้องการลบคำสั่งซื้อ #${order.id} ของ "${order.customer_name}" ใช่ไหม?${restoreNote}`)) {
      return;
    }
    try {
      const res = await api.delete(`/orders/${order.id}`);
      if (selectedOrder && String(selectedOrder.id) === String(order.id)) {
        closeOrderModal();
      }
      await Promise.all([fetchOrders(), fetchData()]);
      showToast(res.data?.message || `ลบคำสั่งซื้อ #${order.id} แล้ว`);
    } catch (err) {
      handleAdminAuthError(err, 'ลบคำสั่งซื้อไม่สำเร็จ');
    }
  };

  const handleDeleteInventoryLoss = async (loss) => {
    if (
      !window.confirm(
        `ต้องการลบรายการสินค้าสูญหาย "${loss.product_name}" (${loss.quantity} ชิ้น) ใช่ไหม?\n(ระบบจะคืนสต็อก ${loss.quantity} ชิ้นกลับเข้าคลัง)`
      )
    ) {
      return;
    }
    try {
      const res = await api.delete(`/admin/inventory/losses/${loss.id}`);
      await Promise.all([fetchData(), fetchInventoryLosses()]);
      showToast(res.data?.message || 'ลบประวัติสินค้าสูญหายแล้ว');
    } catch (err) {
      handleAdminAuthError(err, 'ลบประวัติสินค้าสูญหายไม่สำเร็จ');
    }
  };

  const openOrderModal = (order) => {
    setSelectedOrder(order);
    setTrackingCarrierInput(order.shipping_carrier || '');
    setTrackingNumberInput(order.tracking_number || '');
  };

  const closeOrderModal = () => {
    setSelectedOrder(null);
    setTrackingCarrierInput('');
    setTrackingNumberInput('');
  };

  const handleUpdateOrderStatus = async (orderId, nextStatus) => {
    const currentOrder =
      orders.find((o) => String(o.id) === String(orderId)) ||
      (selectedOrder && String(selectedOrder.id) === String(orderId) ? selectedOrder : null);
    const prevStatus = currentOrder?.status;
    let cancelReason = '';
    let lossReason = '';

    if (prevStatus && prevStatus !== nextStatus) {
      if (nextStatus === 'CANCELLED') {
        cancelReason = window.prompt('ระบุเหตุผลที่ยกเลิกออเดอร์:') || '';
        if (!cancelReason.trim()) {
          showToast('กรุณาระบุเหตุผลก่อนยกเลิกออเดอร์', 'error');
          return;
        }
        const ok = window.confirm(
          currentOrder?.status === 'LOST'
            ? `ยืนยันปิดออเดอร์สูญหาย #${orderId}?\nสต็อกจะไม่ถูกคืน เพราะสินค้าสูญหายระหว่างจัดส่ง`
            : `ยืนยันยกเลิกคำสั่งซื้อ #${orderId}?\nระบบจะคืนสต็อกสินค้ากลับเข้าคลังให้อัตโนมัติ`
        );
        if (!ok) return;
      } else if (nextStatus === 'LOST') {
        lossReason = window.prompt('ระบุรายละเอียด/เหตุผลที่พัสดุสูญหาย (สต็อกจะไม่ถูกคืน):') || '';
        if (!lossReason.trim()) {
          showToast('กรุณาระบุเหตุผลก่อนบันทึกพัสดุสูญหาย', 'error');
          return;
        }
      } else if (prevStatus === 'CANCELLED') {
        const ok = window.confirm(
          `ต้องการเปลี่ยนคำสั่งซื้อ #${orderId} กลับจาก CANCELLED เป็น ${nextStatus}?\nระบบจะตัดสต็อกสินค้าออกจากคลังอีกครั้ง`
        );
        if (!ok) return;
      }
    }

    try {
      const payload = { status: nextStatus };
      if (cancelReason) payload.cancel_reason = cancelReason.trim();
      if (lossReason) payload.loss_reason = lossReason.trim();
      const res = await api.put(`/orders/${orderId}`, payload);
      const updated = res.data.order;
      setOrders((prev) =>
        prev.map((o) =>
          String(o.id) === String(orderId)
            ? {
                ...o,
                status: updated.status,
                shipped_at: updated.shipped_at,
                cancel_reason: updated.cancel_reason,
                loss_reason: updated.loss_reason,
              }
            : o
        )
      );
      setSelectedOrder((prev) =>
        prev && String(prev.id) === String(orderId)
          ? {
              ...prev,
              status: updated.status,
              shipped_at: updated.shipped_at,
              cancel_reason: updated.cancel_reason,
              loss_reason: updated.loss_reason,
            }
          : prev
      );

      if (res.data.stock_action === 'restored') {
        fetchData();
        showToast(`ยกเลิกคำสั่งซื้อ #${orderId} และคืนสต็อกเรียบร้อยแล้ว`);
      } else if (res.data.stock_action === 'deducted') {
        fetchData();
        showToast(`เปิดคำสั่งซื้อ #${orderId} กลับและตัดสต็อกอีกครั้งแล้ว`);
      }
    } catch (err) {
      handleAdminAuthError(err, 'อัปเดตสถานะไม่สำเร็จ');
    }
  };

  const handleSaveTracking = async (orderId, nextStatus) => {
    const carrier = trackingCarrierInput.trim();
    const tracking = trackingNumberInput.trim();

    if (nextStatus === 'SHIPPED' && !tracking) {
      const proceed = window.confirm('ยังไม่ได้กรอกเลขพัสดุ ต้องการเปลี่ยนสถานะเป็น SHIPPED เลยไหม?');
      if (!proceed) return;
    }

    setTrackingSaving(true);
    try {
      const payload = {
        shipping_carrier: carrier,
        tracking_number: tracking,
      };
      if (nextStatus) payload.status = nextStatus;

      const res = await api.put(`/orders/${orderId}`, payload);
      const updated = res.data.order;

      setOrders((prev) =>
        prev.map((o) =>
          String(o.id) === String(orderId)
            ? {
                ...o,
                status: updated.status,
                shipping_carrier: updated.shipping_carrier,
                tracking_number: updated.tracking_number,
                shipped_at: updated.shipped_at,
              }
            : o
        )
      );
      setSelectedOrder((prev) =>
        prev && String(prev.id) === String(orderId)
          ? {
              ...prev,
              status: updated.status,
              shipping_carrier: updated.shipping_carrier,
              tracking_number: updated.tracking_number,
              shipped_at: updated.shipped_at,
            }
          : prev
      );

      showToast(
        nextStatus === 'SHIPPED'
          ? 'บันทึกเลขพัสดุและเปลี่ยนสถานะเป็น SHIPPED แล้ว'
          : 'บันทึกข้อมูลการจัดส่งเรียบร้อย'
      );
    } catch (err) {
      handleAdminAuthError(err, 'บันทึกเลขพัสดุไม่สำเร็จ');
    } finally {
      setTrackingSaving(false);
    }
  };

  const handleCopyAddress = async (order) => {
    const text = `ผู้รับ: ${order.customer_name}\nโทร: ${order.customer_phone}\nที่อยู่: ${order.shipping_address}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedOrderId(order.id);
      setTimeout(() => setCopiedOrderId(null), 2000);
    } catch {
      showToast('คัดลอกไม่สำเร็จ กรุณาลากคลุมคัดลอกเอง', 'error');
    }
  };

  const handleCopyTracking = async (orderId, trackingNumber) => {
    try {
      await navigator.clipboard.writeText(trackingNumber);
      setCopiedTrackingId(String(orderId));
      setTimeout(() => {
        setCopiedTrackingId((prev) => (prev === String(orderId) ? null : prev));
      }, 2000);
    } catch {
      showToast('คัดลอกไม่สำเร็จ กรุณาลากคลุมคัดลอกเอง', 'error');
    }
  };

  const getCartKey = (productId, size) =>
    `${String(productId)}::${String(size || 'M').trim().toUpperCase()}`;

  const getProductQtyInCart = (cartList, productId) =>
    cartList
      .filter((item) => String(item.id) === String(productId))
      .reduce((sum, item) => sum + item.quantity, 0);

  const addToCart = (product, explicitSize) => {
    const size = String(explicitSize || selectedSizes[product.id] || getDefaultSize(product))
      .trim()
      .toUpperCase();

    const totalForProduct = getProductQtyInCart(cart, product.id);
    if (totalForProduct >= product.stock_quantity) {
      showToast(
        `สินค้า "${product.name}" มีสต็อกรวม ${product.stock_quantity} ชิ้น (อยู่ในตะกร้าครบแล้ว)`,
        'error'
      );
      return;
    }

    setCheckoutStep('details');
    setSelectedSizes((prev) => ({ ...prev, [product.id]: size }));
    setCart((prev) => {
      const currentTotal = getProductQtyInCart(prev, product.id);
      if (currentTotal >= product.stock_quantity) return prev;
      const key = getCartKey(product.id, size);
      const existing = prev.find((item) => item.cartKey === key);
      if (existing) {
        return prev.map((item) =>
          item.cartKey === key ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { ...product, size, cartKey: key, quantity: 1 }];
    });

    playAddToBag();
    showToast(`เพิ่ม ${product.name} (${size}) ลงถุงช้อปปิ้งแล้ว`);
  };

  const updateQuantity = (cartKey, delta) => {
    const target = cart.find((item) => item.cartKey === cartKey);
    if (!target) return;

    if (delta > 0) {
      const totalForProduct = getProductQtyInCart(cart, target.id);
      if (totalForProduct + delta > target.stock_quantity) {
        showToast(`สินค้า "${target.name}" มีสต็อกรวมเพียง ${target.stock_quantity} ชิ้น`, 'error');
        return;
      }
    }

    setCart((prev) =>
      prev
        .map((item) =>
          item.cartKey === cartKey ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  // ลบสินค้าออกจากถุงช้อปปิ้งทันที (ปุ่มถังขยะใน BAG)
  const removeFromCart = (cartKey) => {
    const target = cart.find((item) => item.cartKey === cartKey);
    setCart((prev) => prev.filter((item) => item.cartKey !== cartKey));
    playClick();
    if (target) {
      showToast(`ลบ "${target.name}" ออกจากถุงช้อปปิ้งแล้ว`);
    }
  };

  const updateCartItemSize = (cartKey, newSize) => {
    const normalizedSize = String(newSize || 'M').trim().toUpperCase();
    setCart((prev) => {
      const target = prev.find((item) => item.cartKey === cartKey);
      if (!target || target.size === normalizedSize) return prev;

      const newKey = getCartKey(target.id, normalizedSize);
      const sameSizeItem = prev.find((item) => item.cartKey === newKey);

      if (sameSizeItem) {
        const mergedQty = Math.min(sameSizeItem.quantity + target.quantity, target.stock_quantity);
        return prev
          .filter((item) => item.cartKey !== cartKey)
          .map((item) => (item.cartKey === newKey ? { ...item, quantity: mergedQty } : item));
      }

      return prev.map((item) =>
        item.cartKey === cartKey ? { ...item, size: normalizedSize, cartKey: newKey } : item
      );
    });
  };

  const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
  const totalPrice = cart.reduce((sum, item) => sum + Number(item.price) * item.quantity, 0);
  const paymentExpiresAtMs = paymentModal?.expiresAt
    ? new Date(paymentModal.expiresAt).getTime()
    : 0;
  const paymentRemainingSeconds = Math.max(
    0,
    Math.ceil((paymentExpiresAtMs - paymentNow) / 1000)
  );
  const paymentCountdown = `${Math.floor(paymentRemainingSeconds / 60)}:${String(
    paymentRemainingSeconds % 60
  ).padStart(2, '0')}`;

  const handleContinueToPayment = (e) => {
    e.preventDefault();
    setCheckoutStep('payment');
  };

  const handleCheckout = async (e) => {
    e.preventDefault();
    if (cart.length === 0) return;

    const submittedPhone = customerPhone.trim();
    const submittedMethod = paymentMethod;
    const submittedTotal = totalPrice;

    setSubmitting(true);
    try {
      const payload = {
        customer_name: customerName,
        customer_phone: submittedPhone,
        shipping_address: shippingAddress,
        payment_method: submittedMethod,
        items: cart.map((item) => ({
          product_id: item.id,
          quantity: item.quantity,
          size: item.size || null,
        })),
      };

      const res = await api.post('/orders', payload);
      const createdOrder = res.data.order;
      const createdId = String(createdOrder.id);

      // บันทึกเป็นออเดอร์ของลูกค้าบนเบราว์เซอร์นี้ทันที (ไม่หายแม้ปิดหน้าจ่ายเงิน)
      const nextRef = {
        id: createdId,
        phone: submittedPhone,
        created_at: createdOrder.created_at || new Date().toISOString(),
        payment_method: createdOrder.payment_method || submittedMethod,
        total_price: createdOrder.total_price ?? submittedTotal,
        expires_at: res.data.payment?.expires_at || null,
        has_slip: false,
        customer_confirmed_at: null,
      };
      const nextRefs = [
        nextRef,
        ...myOrderRefs.filter((r) => String(r.id) !== createdId),
      ].slice(0, 30);

      setMyOrderRefs(nextRefs);
      setExpandedMyOrderId(createdId);
      setCart([]);
      setCustomerName('');
      setCustomerPhone('');
      setShippingAddress('');
      setCheckoutStep('details');
      setIsCartOpen(false);
      fetchData();

      if (res.data.payment?.method === 'QR') {
        setPaymentError('');
        setSlipPreviewData('');
        setSlipFileName('');
        setPaymentNow(Date.now());
        setPaymentModal({
          orderId: createdOrder.id,
          amount: res.data.payment.amount,
          expiresAt:
            res.data.payment.expires_at ||
            new Date(Date.now() + QR_PAYMENT_TIMEOUT_MS).toISOString(),
          paymentToken: res.data.payment.payment_token,
          customerConfirmed: false,
          orderStatus: 'PENDING',
        });
        pushAppNotification(
          `customer-order-${createdId}-payment`,
          `ออเดอร์ #${createdId} รอชำระเงิน`,
          `ยอด ฿${Number(res.data.payment.amount).toLocaleString()} กรุณาชำระและยืนยันภายใน 240 วินาที`
        );
      } else {
        setView('orders');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        showToast(`สั่งซื้อสำเร็จ! กำลังแสดงคำสั่งซื้อ #${createdId}`);
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'เกิดข้อผิดพลาดในการสั่งซื้อ', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // ดึงออเดอร์ของตัวเองกลับมากรณีเปลี่ยนเครื่องหรือล้างข้อมูลเบราว์เซอร์
  const handleVerifyExistingOrder = async (e) => {
    e.preventDefault();
    setTrackError('');
    setTrackLoading(true);
    try {
      const cleanId = trackOrderId.trim().replace(/^#/, '');
      const cleanPhone = trackPhone.trim();
      const res = await api.post('/orders/track', {
        order_id: cleanId,
        phone: cleanPhone,
      });
      const order = res.data.order;
      const foundId = String(order.id);
      const nextRef = {
        id: foundId,
        phone: cleanPhone,
        created_at: order.created_at || new Date().toISOString(),
        payment_method: order.payment_method,
        total_price: order.total_price,
        expires_at: order.payment_expires_at || null,
        has_slip: Boolean(order.has_slip),
      };
      const nextRefs = [
        nextRef,
        ...myOrderRefs.filter((r) => String(r.id) !== foundId),
      ].slice(0, 30);

      setMyOrderRefs(nextRefs);
      setMyOrdersData((prev) => [
        { ref: nextRef, order, error: '' },
        ...prev.filter((entry) => String(entry.ref.id) !== foundId),
      ]);
      setExpandedMyOrderId(foundId);
      setTrackOrderId('');
      setTrackPhone('');
      setShowVerifyOrderForm(false);
      showToast(`เพิ่มคำสั่งซื้อ #${foundId} ลงในรายการของคุณแล้ว`);
    } catch (err) {
      setTrackError(err.response?.data?.message || 'ไม่พบข้อมูลคำสั่งซื้อ หรือเบอร์โทรไม่ตรงกัน');
    } finally {
      setTrackLoading(false);
    }
  };

  const removeMyOrderRef = (orderId) => {
    const idStr = String(orderId);
    if (
      !window.confirm(
        `ต้องการซ่อนคำสั่งซื้อ #${idStr} ออกจากรายการในเบราว์เซอร์นี้ใช่ไหม?\n(ไม่ได้ยกเลิกคำสั่งซื้อในระบบ)`
      )
    ) {
      return;
    }
    setMyOrderRefs((prev) => prev.filter((r) => String(r.id) !== idStr));
    setMyOrdersData((prev) => prev.filter((entry) => String(entry.ref.id) !== idStr));
    setExpandedMyOrderId((prev) => (prev === idStr ? null : prev));
  };

  const compressSlipToDataUrl = (file) =>
    new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) {
        reject(new Error('กรุณาเลือกไฟล์รูปภาพ (.jpg, .png, .webp)'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('อ่านไฟล์รูปภาพไม่สำเร็จ'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('ไฟล์รูปภาพเสียหายหรือไม่รองรับ'));
        img.onload = () => {
          const maxDim = 1200;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const ratio = Math.min(maxDim / width, maxDim / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(String(reader.result));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
          resolve(dataUrl);
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });

  const handleSelectSlipFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPaymentError('');
    setSlipProcessing(true);
    try {
      const dataUrl = await compressSlipToDataUrl(file);
      setSlipPreviewData(dataUrl);
      setSlipFileName(file.name);
      playClick();
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : 'ไม่สามารถประมวลผลรูปสลิปได้');
      playErrorTone();
    } finally {
      setSlipProcessing(false);
    }
  };

  const handleConfirmQrPayment = async (e) => {
    e.preventDefault();
    if (!paymentModal || paymentModal.customerConfirmed || paymentConfirming) return;
    if (!slipPreviewData) {
      setPaymentError('กรุณาแนบรูปสลิปการโอนเงินก่อนกดยืนยัน');
      playErrorTone();
      return;
    }
    setPaymentError('');
    setPaymentConfirming(true);
    try {
      const res = await api.post(
        `/orders/${paymentModal.orderId}/confirm-payment`,
        { payment_token: paymentModal.paymentToken, slip_data: slipPreviewData },
        { headers: { 'x-payment-token': paymentModal.paymentToken } }
      );
      setPaymentModal((prev) =>
        prev
          ? {
              ...prev,
              customerConfirmed: true,
              customerConfirmedAt: res.data.customer_confirmed_at,
              expiresAt: res.data.expires_at,
            }
          : null
      );
      setMyOrderRefs((prev) =>
        prev.map((ref) =>
          String(ref.id) === String(paymentModal.orderId)
            ? {
                ...ref,
                has_slip: true,
                expires_at: res.data.expires_at,
                customer_confirmed_at: res.data.customer_confirmed_at,
              }
            : ref
        )
      );
      void refreshMyOrders();
      playAddToBag();
      pushAppNotification(
        `customer-order-${paymentModal.orderId}-confirmed`,
        `แนบสลิปออเดอร์ #${paymentModal.orderId} แล้ว`,
        'ออเดอร์กำลังรอร้านค้าตรวจสอบสลิปการโอนเงิน'
      );
      setPaymentNow(Date.now());
    } catch (err) {
      const message = err.response?.data?.message || 'ยืนยันการชำระเงินไม่สำเร็จ กรุณาลองใหม่';
      setPaymentError(message);
      if (err.response?.status === 410) {
        setPaymentModal((prev) =>
          prev ? { ...prev, expired: true, cancelReason: err.response?.data?.cancel_reason || message } : null
        );
        void refreshMyOrders();
      }
    } finally {
      setPaymentConfirming(false);
    }
  };

  const handleClosePaymentModal = () => {
    if (paymentModal && !paymentModal.customerConfirmed && !paymentModal.expired) {
      const ok = window.confirm(
        `ยังไม่ได้กดยืนยันออเดอร์ #${paymentModal.orderId}\nหากไม่ยืนยันภายใน 240 วินาที ระบบจะยกเลิกออเดอร์และคืนสต็อก ต้องการปิดหน้านี้ไหม?`
      );
      if (!ok) return;
    }
    const orderIdStr = paymentModal ? String(paymentModal.orderId) : '';
    setPaymentModal(null);
    setPaymentError('');
    if (orderIdStr) setExpandedMyOrderId(orderIdStr);
    setView('orders');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goToOrdersFromPayment = () => {
    const orderIdStr = paymentModal ? String(paymentModal.orderId) : '';
    setPaymentModal(null);
    setPaymentError('');
    if (orderIdStr) setExpandedMyOrderId(orderIdStr);
    setView('orders');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderPaymentBadge = (order) => {
    if (order.payment_method !== 'QR') return <span className="pill-badge muted">-</span>;
    if (order.slip_url && order.status === 'PENDING') {
      return <span className="pill-badge warn">รอตรวจสลิป</span>;
    }
    if (order.slip_url) {
      return <span className="pill-badge ok">มีสลิปแล้ว</span>;
    }
    if (order.customer_confirmed_at && order.status === 'PENDING') {
      return <span className="pill-badge warn">รอ Admin ตรวจ</span>;
    }
    if (order.status === 'PENDING') return <span className="pill-badge muted">รอลูกค้ายืนยัน</span>;
    if (order.status === 'PAID') return <span className="pill-badge ok">ยืนยันแล้ว</span>;
    return <span className="pill-badge muted">-</span>;
  };

  const getTrackStep = (status) => {
    if (status === 'PENDING') return 1;
    if (status === 'PAID') return 2;
    if (status === 'SHIPPED' || status === 'LOST') return 3;
    return 0;
  };

  const getTrackStatusNote = (order) => {
    if (order.status === 'CANCELLED') {
      return `คำสั่งซื้อนี้ถูกยกเลิกแล้ว: ${order.cancel_reason || 'ยกเลิกโดยร้านค้า'}`;
    }
    if (order.status === 'LOST') {
      return `พัสดุสูญหาย: ${order.loss_reason || 'กรุณาติดต่อร้านค้าเพื่อติดตามพัสดุ'}`;
    }
    if (order.status === 'SHIPPED') {
      return 'พัสดุถูกจัดส่งออกจากร้านเรียบร้อยแล้ว';
    }
    if (order.status === 'PAID') {
      return 'ยืนยันยอดชำระเรียบร้อย ร้านค้ากำลังเตรียมแพ็กสินค้าเพื่อจัดส่ง';
    }
    if (order.payment_method === 'COD') {
      return 'รับคำสั่งซื้อแบบเก็บเงินปลายทาง (COD) แล้ว รอร้านค้ายืนยันและจัดส่ง';
    }
    if (order.has_slip) {
      return 'ได้รับสลิปโอนเงินแล้ว กำลังรอแอดมินตรวจสอบยอดเงิน';
    }
    if (order.customer_confirmed_at) {
      return 'ลูกค้ายืนยันชำระเงินแล้ว กำลังรอ Admin ตรวจสอบยอด';
    }
    return 'รอลูกค้าชำระและกดยืนยันภายใน 240 วินาที';
  };

  const orderCounts = {
    ALL: orders.length,
    WAITING_ADMIN: orders.filter(
      (o) =>
        o.payment_method === 'QR' &&
        o.status === 'PENDING' &&
        (Boolean(o.customer_confirmed_at) || Boolean(o.slip_url))
    ).length,
    PENDING: orders.filter((o) => o.status === 'PENDING').length,
    PAID: orders.filter((o) => o.status === 'PAID').length,
    SHIPPED: orders.filter((o) => o.status === 'SHIPPED').length,
    LOST: orders.filter((o) => o.status === 'LOST').length,
    CANCELLED: orders.filter((o) => o.status === 'CANCELLED').length,
  };

  const filteredOrders = orders.filter((o) => {
    const matchStatus =
      orderFilter === 'ALL'
        ? true
        : orderFilter === 'WAITING_ADMIN'
          ? o.payment_method === 'QR' &&
            o.status === 'PENDING' &&
            (Boolean(o.customer_confirmed_at) || Boolean(o.slip_url))
          : o.status === orderFilter;

    const raw = orderSearch.trim();
    if (!raw) return matchStatus;

    if (raw.startsWith('#')) {
      const idQuery = raw.slice(1).trim();
      if (!idQuery) return matchStatus;
      return matchStatus && String(o.id) === idQuery;
    }
    if (/^\d{1,2}$/.test(raw)) {
      return matchStatus && String(o.id) === raw;
    }

    const q = raw.toLowerCase();
    const isPhoneLike = /^[\d\s\-()+]+$/.test(raw);
    const digits = isPhoneLike ? raw.replace(/\D/g, '') : '';
    const orderPhoneDigits = String(o.customer_phone || '').replace(/\D/g, '');

    return (
      matchStatus &&
      (String(o.id) === q ||
        String(o.customer_name || '').toLowerCase().includes(q) ||
        (digits.length >= 3 && orderPhoneDigits.includes(digits)) ||
        String(o.tracking_number || '').toLowerCase().includes(q) ||
        String(o.shipping_carrier || '').toLowerCase().includes(q))
    );
  });

  // ฟังก์ชันเรียงลำดับสินค้า ใช้ร่วมกันทั้งหน้าร้านค้าและตารางสินค้าฝั่ง Admin
  const sortProductsList = (list, sortMode) => {
    const arr = [...list];
    switch (sortMode) {
      case 'price_asc':
        return arr.sort((a, b) => Number(a.price) - Number(b.price));
      case 'price_desc':
        return arr.sort((a, b) => Number(b.price) - Number(a.price));
      case 'newest':
        return arr.sort(
          (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
        );
      case 'name_asc':
        return arr.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'th'));
      case 'stock_asc':
        return arr.sort((a, b) => Number(a.stock_quantity) - Number(b.stock_quantity));
      default:
        return arr.sort((a, b) => Number(a.id) - Number(b.id));
    }
  };

  const filteredProducts = sortProductsList(
    products.filter((p) => {
      const matchCategory =
        selectedCategory === 'all' || String(p.category_id) === String(selectedCategory);
      const matchSearch = p.name.toLowerCase().includes(search.toLowerCase());
      const matchStock = !hideOutOfStock || Number(p.stock_quantity) > 0;
      return matchCategory && matchSearch && matchStock;
    }),
    productSort
  );

  const adminProductCounts = {
    ALL: products.length,
    IN_STOCK: products.filter((p) => Number(p.stock_quantity) > 0).length,
    LOW_STOCK: products.filter((p) => Number(p.stock_quantity) > 0 && Number(p.stock_quantity) <= 5).length,
    OUT_OF_STOCK: products.filter((p) => Number(p.stock_quantity) <= 0).length,
  };

  const adminFilteredProducts = sortProductsList(
    products.filter((p) => {
      const qty = Number(p.stock_quantity);
      if (adminProductStockFilter === 'IN_STOCK') return qty > 0;
      if (adminProductStockFilter === 'LOW_STOCK') return qty > 0 && qty <= 5;
      if (adminProductStockFilter === 'OUT_OF_STOCK') return qty <= 0;
      return true;
    }),
    adminProductSort
  );

  const todayDateStr = new Date().toDateString();
  const confirmedOrders = orders.filter((o) => o.status === 'PAID' || o.status === 'SHIPPED');
  const totalRevenue = confirmedOrders.reduce((sum, o) => sum + Number(o.total_price || 0), 0);
  const todayRevenue = confirmedOrders
    .filter((o) => o.created_at && new Date(o.created_at).toDateString() === todayDateStr)
    .reduce((sum, o) => sum + Number(o.total_price || 0), 0);
  const pendingCodRevenue = orders
    .filter((o) => o.status === 'PENDING')
    .reduce((sum, o) => sum + Number(o.total_price || 0), 0);

  const toggleWishlist = (product) => {
    const idKey = String(product.id);
    const exists = wishlistIds.includes(idKey);
    playClick();
    setWishlistIds((prev) => {
      const next = exists ? prev.filter((id) => id !== idKey) : [idKey, ...prev];
      try {
        localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
    showToast(
      exists ? `นำ "${product.name}" ออกจากรายการโปรดแล้ว` : `เพิ่ม "${product.name}" ในรายการโปรดแล้ว`,
      'success'
    );
  };

  const wishlistProducts = products.filter((p) => wishlistIds.includes(String(p.id)));

  // แยกสินค้าจาก Campaign 01 Lookbook ออกเป็นรายชิ้น (Shell Jacket, Boxy Hoodie, Cargo Pants)
  const lookbookItems = [
    products.find((p) => /technical\s*shell\s*jacket|shell\s*jacket/i.test(p.name || '')),
    products.find((p) => /boxy\s*washed\s*hoodie|hoodie/i.test(p.name || '')),
    products.find((p) => /parachute\s*cargo|cargo/i.test(p.name || '')),
  ].filter((item, idx, arr) => item && arr.findIndex((x) => x.id === item.id) === idx);

  const heroProduct =
    lookbookItems[0] ||
    products.find((p) => getProductImages(p.image_url).length > 0) ||
    null;
  const unreadNotificationCount = appNotifications.reduce(
    (count, notification) => count + (notification.read ? 0 : 1),
    0
  );

  return (
    <div className="site-shell" data-theme={theme}>
      {/* Header 3 โซน */}
      <header className="site-header">
        <div className="header-inner">
          <nav className="header-left" aria-label="Main navigation">
            {/* สวิตช์ Dark / Light Mode แบบ Pill Animation ชัดขึ้นอยู่ซ้ายสุด */}
            <button
              type="button"
              role="switch"
              aria-checked={theme === 'dark'}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'สลับเป็น Light Mode' : 'สลับเป็น Dark Mode'}
              className={`theme-switch ${theme === 'dark' ? 'is-dark' : ''}`}
              onClick={toggleTheme}
            >
              <span className="switch-bg-icons" aria-hidden="true">
                <span className="switch-bg-sun">
                  <IconSun size={13} strokeWidth={2} />
                </span>
                <span className="switch-bg-moon">
                  <IconMoon size={12} strokeWidth={2} />
                </span>
              </span>
              <span className="switch-thumb" aria-hidden="true">
                <span className="thumb-icon thumb-sun">
                  <IconSun size={15} strokeWidth={2.2} />
                </span>
                <span className="thumb-icon thumb-moon">
                  <IconMoon size={14} strokeWidth={2.2} />
                </span>
              </span>
            </button>

            {view !== 'admin' && (
              <>
                <button
                  type="button"
                  className={`header-link ${view === 'store' && selectedCategory === 'all' ? 'active' : ''}`}
                  onClick={() => {
                    setView('store');
                    setSelectedCategory('all');
                    setIsProductMenuOpen(false);
                  }}
                >
                  SHOP
                </button>
                <div className="product-nav-wrap" ref={productMenuRef}>
                  <button
                    type="button"
                    aria-expanded={isProductMenuOpen}
                    aria-haspopup="menu"
                    className={`header-link product-nav-trigger ${isProductMenuOpen || (view === 'store' && selectedCategory !== 'all') ? 'active' : ''}`}
                    onClick={() => {
                      playClick();
                      setIsSearchOpen(false);
                      setIsProductMenuOpen((prev) => !prev);
                    }}
                  >
                    <span>PRODUCT</span>
                    <span className={`nav-caret ${isProductMenuOpen ? 'open' : ''}`} aria-hidden="true">▾</span>
                  </button>

                  {isProductMenuOpen && (
                    <div className="product-nav-dropdown" role="menu" aria-label="Product categories">
                      <div className="product-nav-header">
                        <span className="signal-dot" aria-hidden="true" />
                        <span>COLLECTIONS / CATEGORIES</span>
                      </div>
                      <button
                        type="button"
                        role="menuitem"
                        className={`product-nav-item ${selectedCategory === 'all' ? 'active' : ''}`}
                        onClick={() => {
                          playClick();
                          setSelectedCategory('all');
                          setIsProductMenuOpen(false);
                          scrollToCatalog();
                        }}
                      >
                        <span>ALL ARCHIVE</span>
                        <span className="product-nav-count">{products.length}</span>
                      </button>
                      {categories.map((cat) => {
                        const catCount = products.filter(
                          (p) => String(p.category_id) === String(cat.id)
                        ).length;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            role="menuitem"
                            className={`product-nav-item ${String(selectedCategory) === String(cat.id) ? 'active' : ''}`}
                            onClick={() => {
                              playClick();
                              setSelectedCategory(cat.id);
                              setIsProductMenuOpen(false);
                              scrollToCatalog();
                            }}
                          >
                            <span>{cat.name}</span>
                            <span className="product-nav-count">{catCount}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className={`header-link ${view === 'orders' ? 'active' : ''}`}
                  onClick={() => {
                    setIsProductMenuOpen(false);
                    setView('orders');
                  }}
                >
                  <span className="label-desktop">MY ORDERS</span>
                  <span className="label-mobile">ORDERS</span>
                  {myOrderRefs.length > 0 && (
                    <span className="orders-dot-count">{myOrderRefs.length}</span>
                  )}
                </button>
                <button
                  type="button"
                  className="header-link hide-mobile"
                  onClick={() => setIsSizeChartOpen(true)}
                >
                  SIZE GUIDE
                </button>
              </>
            )}
          </nav>

          {view === 'admin' ? (
            <div className="brand-wordmark brand-static">
              VOID® <span className="admin-mode-tag">ADMIN</span>
            </div>
          ) : (
            <button
              type="button"
              className="brand-wordmark"
              onClick={() => {
                setView('store');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              VOID®
            </button>
          )}

          <div className="header-right">
            {view === 'admin' ? (
              <button
                type="button"
                className="header-link"
                onClick={exitAdminToStore}
              >
                กลับหน้าร้าน
              </button>
            ) : (
              <>
                {view === 'store' && (
                  <>
                    <button
                      type="button"
                      className="header-search-pill"
                      aria-label="เปิดแถบค้นหาสินค้า"
                      onClick={() => {
                        setIsProductMenuOpen(false);
                        setIsSearchOpen(true);
                      }}
                    >
                      <span className={`pill-placeholder-text ${search ? 'has-value' : ''}`}>
                        {search || 'คุณกำลังมองหาอะไรอยู่?'}
                      </span>
                      <span className="pill-search-btn" aria-hidden="true">
                        <IconSearch />
                      </span>
                    </button>

                    <button
                      type="button"
                      className={`icon-action-btn mobile-search-toggle ${isSearchOpen ? 'active' : ''}`}
                      aria-label="Search products"
                      onClick={() => {
                        setIsProductMenuOpen(false);
                        setIsSearchOpen((prev) => !prev);
                      }}
                    >
                      {isSearchOpen ? <IconClose /> : <IconSearch />}
                    </button>
                  </>
                )}

                <button
                  type="button"
                  className={`wishlist-header-btn ${view === 'wishlist' ? 'active' : ''}`}
                  aria-label={`รายการโปรด (${wishlistProducts.length} ชิ้น)`}
                  title="รายการโปรด"
                  onClick={() => {
                    playClick();
                    setIsProductMenuOpen(false);
                    setIsSearchOpen(false);
                    setView((prev) => (prev === 'wishlist' ? 'store' : 'wishlist'));
                  }}
                >
                  <IconHeart filled={view === 'wishlist'} size={18} />
                  {wishlistProducts.length > 0 && (
                    <span className="wishlist-count-badge">{wishlistProducts.length}</span>
                  )}
                </button>

                <button
                  type="button"
                  className={`sfx-toggle-btn ${sfxOn ? 'is-on' : ''}`}
                  aria-label={sfxOn ? 'Mute sound effects' : 'Enable sound effects'}
                  title={sfxOn ? 'ปิดเสียง SFX' : 'เปิดเสียง SFX'}
                  onClick={toggleSfx}
                >
                  <IconSound on={sfxOn} />
                  <span className="hide-mobile">{sfxOn ? 'SFX ON' : 'SFX OFF'}</span>
                </button>

                <button
                  type="button"
                  className="bag-trigger"
                  aria-label={`Open bag (${totalItems} items)`}
                  onClick={() => {
                    playDrawerWhoosh(true);
                    setIsCartOpen(true);
                  }}
                >
                  <IconBag />
                  <span className={`bag-count ${totalItems > 0 ? 'has-items' : ''}`}>{totalItems}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* แถบค้นหาสไตล์ Editorial (เปิดเมื่อกดช่อง Pill ด้านบน) */}
        {view === 'store' && isSearchOpen && (
          <div className="search-drawer">
            <div className="search-drawer-inner">
              <form
                className="search-bar-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  scrollToCatalog();
                }}
              >
                <div className="search-input-shell">
                  <span className="search-input-icon" aria-hidden="true">
                    <IconSearch />
                  </span>
                  <input
                    type="text"
                    autoFocus
                    placeholder="คุณกำลังมองหาอะไรอยู่? เช่น Hoodie, Jacket, Cargo..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  {search && (
                    <button
                      type="button"
                      className="search-clear-icon"
                      aria-label="ล้างคำค้นหา"
                      onClick={() => setSearch('')}
                    >
                      <IconClose />
                    </button>
                  )}
                </div>

                <button type="submit" className="search-submit-btn">
                  SEARCH
                </button>
                <button
                  type="button"
                  className="search-dismiss-btn"
                  aria-label="ย้อนกลับและปิดแถบค้นหา"
                  onClick={() => setIsSearchOpen(false)}
                >
                  Back
                </button>
              </form>

              <div className="search-quick-row">
                <span className="search-quick-label">POPULAR:</span>
                {['Hoodie', 'Jacket', 'Cargo', 'Bodysuit', 'Boot', 'Runner', 'Tee'].map((term) => (
                  <button
                    key={term}
                    type="button"
                    className={`search-quick-pill ${search.toLowerCase() === term.toLowerCase() ? 'active' : ''}`}
                    onClick={() => {
                      playClick();
                      setSearch(term);
                      scrollToCatalog();
                    }}
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Editorial Hero Split */}
      {view === 'store' && (
        <>
          <section className="hero-editorial">
          <div className="hero-copy-col">
            <div className="hero-eyebrow">
              <span className="signal-dot" aria-hidden="true" />
              <span>NEW DROP / 2026 ARCHIVE</span>
            </div>
            <h1 className="hero-headline">
              BUILT FOR
              <br />
              THE STREETS.
            </h1>
            <p className="hero-description">
              เสื้อผ้าทรง Oversized โทนเรียบคม คัดเลือกขนาดง่าย พร้อมตารางวัดรอบอกและรอบเอวก่อนสั่งซื้อทุกชิ้น
            </p>
            <div className="hero-cta-row">
              <button type="button" className="btn-primary" onClick={scrollToCatalog}>
                SHOP ALL ({products.length})
              </button>
              <button
                type="button"
                className="btn-outline"
                onClick={() => setIsSizeChartOpen(true)}
              >
                SIZE GUIDE
              </button>
            </div>
            <div className="hero-editorial-meta">
              <span>01 / TECHNICAL SHELLS</span>
              <span>02 / HEAVYWEIGHT KNITS</span>
              <span>03 / MONOLITH FOOTWEAR</span>
            </div>
          </div>

          <div className="hero-visual-col">
            <button
              type="button"
              className="hero-feature-frame"
              onClick={() => {
                if (lookbookItems.length > 0) {
                  playClick();
                  setIsLookbookOpen(true);
                } else if (heroProduct) {
                  openQuickView(heroProduct);
                } else {
                  scrollToCatalog();
                }
              }}
            >
              <img
                src="/images/hero-lookbook.jpg"
                alt="VOID® Editorial Lookbook Campaign"
                className="hero-feature-img"
              />
              <div className="hero-campaign-tag">
                <span className="signal-dot" aria-hidden="true" />
                <span>VOID® ARCHIVE — CAMPAIGN 01</span>
              </div>
              <div className="hero-feature-caption">
                <span>
                  {lookbookItems.length > 0
                    ? 'CAMPAIGN 01 — SHOP THE LOOK'
                    : heroProduct
                      ? heroProduct.name
                      : 'FW26 EDITORIAL LOOKBOOK'}
                </span>
                <span className="hero-caption-price">
                  {lookbookItems.length > 0
                    ? `แยกชิ้น ${lookbookItems.length} รายการ →`
                    : heroProduct
                      ? `฿${Number(heroProduct.price).toLocaleString()} →`
                      : 'EXPLORE →'}
                </span>
              </div>
            </button>
          </div>
        </section>

        {/* Kinetic Editorial Marquee */}
        <div className="editorial-marquee" aria-hidden="true">
          <div className="marquee-track">
            {[0, 1].map((loopIdx) => (
              <div className="marquee-group" key={loopIdx}>
                <span>FW26 ARCHIVE — DROP 01</span>
                <span className="signal-dot" />
                <span>OVERSIZED SILHOUETTES</span>
                <span className="signal-dot" />
                <span>TECHNICAL SHELLS &amp; HEAVYWEIGHT KNITS</span>
                <span className="signal-dot" />
                <span>MONOLITH FOOTWEAR</span>
                <span className="signal-dot" />
                <span>PROMPTPAY QR &amp; COD AVAILABLE</span>
                <span className="signal-dot" />
              </div>
            ))}
          </div>
        </div>
        </>
      )}

      <main className="main-content" id="catalog-section">
        {view === 'store' ? (
          <>
            <div className="catalog-toolbar">
              <div className="category-tabs" role="tablist">
                <button
                  role="tab"
                  aria-selected={selectedCategory === 'all'}
                  className={`cat-tab ${selectedCategory === 'all' ? 'active' : ''}`}
                  onClick={() => {
                    playClick();
                    setSelectedCategory('all');
                  }}
                >
                  ALL
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    role="tab"
                    aria-selected={String(selectedCategory) === String(cat.id)}
                    className={`cat-tab ${String(selectedCategory) === String(cat.id) ? 'active' : ''}`}
                    onClick={() => {
                      playClick();
                      setSelectedCategory(cat.id);
                    }}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>

              <div className="catalog-meta">
                <button
                  type="button"
                  className={`stock-toggle-btn ${hideOutOfStock ? 'active' : ''}`}
                  onClick={() => {
                    playClick();
                    setHideOutOfStock((prev) => !prev);
                  }}
                  title={hideOutOfStock ? 'คลิกเพื่อแสดงสินค้าหมดด้วย' : 'คลิกเพื่อซ่อนสินค้าหมด'}
                >
                  {hideOutOfStock ? 'เฉพาะพร้อมส่ง ✓' : 'เฉพาะพร้อมส่ง'}
                </button>
                <select
                  className="catalog-sort-select"
                  aria-label="เรียงลำดับสินค้า"
                  value={productSort}
                  onChange={(e) => {
                    playClick();
                    setProductSort(e.target.value);
                  }}
                >
                  <option value="default">เรียงตาม: แนะนำ</option>
                  <option value="newest">มาใหม่ล่าสุด</option>
                  <option value="price_asc">ราคา: ต่ำ → สูง</option>
                  <option value="price_desc">ราคา: สูง → ต่ำ</option>
                  <option value="name_asc">ชื่อสินค้า: A → Z</option>
                </select>
                <span>{filteredProducts.length} ITEMS</span>
              </div>
            </div>

            {search.trim() && (
              <div className="active-search-note">
                กำลังแสดงผลการค้นหา: <strong>&ldquo;{search}&rdquo;</strong>
                <button type="button" onClick={() => setSearch('')}>
                  แสดงทั้งหมด
                </button>
              </div>
            )}

            {loading ? (
              <div className="state-message">กำลังโหลดสินค้า...</div>
            ) : filteredProducts.length === 0 ? (
              <div className="state-message">
                ไม่พบสินค้าที่ตรงกับเงื่อนไข
                <button
                  type="button"
                  className="btn-outline"
                  style={{ marginTop: '14px' }}
                  onClick={() => {
                    setSearch('');
                    setSelectedCategory('all');
                  }}
                >
                  ดูสินค้าทั้งหมด
                </button>
              </div>
            ) : (
              <div className="product-grid">
                {filteredProducts.map((product, idx) => {
                  const imgs = getProductImages(product.image_url);
                  const currentIdx = hoverAngle[product.id] ?? 0;
                  const activeSrc = imgs[currentIdx] || imgs[0];
                  const sizeOptions = getSizeOptionsForProduct(product);
                  const catLabel = getCategoryName(product.category_id);
                  const isOutOfStock = product.stock_quantity <= 0;
                  const isLowStock = product.stock_quantity > 0 && product.stock_quantity <= 5;
                  const isNewDrop = !isOutOfStock && (idx === 0 || idx === 2 || idx === 5);
                  const hoveredSize = cardHoverSize[product.id];
                  const activeHint = hoveredSize
                    ? `${hoveredSize} · ${getSizeMeasurement(hoveredSize)}`
                    : 'กดไซส์เพื่อเพิ่มลงถุงทันที';

                  return (
                    <article
                      className={`product-card${isOutOfStock ? ' is-soldout' : ''}`}
                      key={`${selectedCategory}-${product.id}`}
                      style={{ '--card-delay': `${idx * 55}ms` }}
                      onMouseEnter={() => playHoverTick()}
                    >
                      <div
                        className="product-media"
                        onClick={() => openQuickView(product)}
                        onMouseMove={(e) => {
                          if (imgs.length <= 1) return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          const ratio = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 0.99);
                          const step = Math.floor(ratio * imgs.length);
                          if (hoverAngle[product.id] !== step) {
                            setHoverAngle((prev) => ({ ...prev, [product.id]: step }));
                          }
                        }}
                        onMouseLeave={() => {
                          setHoverAngle((prev) => {
                            const next = { ...prev };
                            delete next[product.id];
                            return next;
                          });
                          setCardHoverSize((prev) => {
                            const next = { ...prev };
                            delete next[product.id];
                            return next;
                          });
                        }}
                      >
                        {activeSrc ? (
                          <img
                            src={activeSrc}
                            alt={product.name}
                            draggable={false}
                            className="product-photo"
                          />
                        ) : (
                          <div className="product-no-photo">NO IMAGE</div>
                        )}

                        {isOutOfStock ? (
                          <span className="media-badge soldout">
                            <span className="signal-dot" aria-hidden="true" />
                            <span>SOLD OUT</span>
                          </span>
                        ) : isLowStock ? (
                          <span className="media-badge low">
                            <span className="signal-dot" aria-hidden="true" />
                            <span>เหลือ {product.stock_quantity} ชิ้น</span>
                          </span>
                        ) : isNewDrop ? (
                          <span className="media-badge new-drop">
                            <span className="signal-dot" aria-hidden="true" />
                            <span>NEW DROP</span>
                          </span>
                        ) : null}

                        <button
                          type="button"
                          className={`wishlist-card-btn ${wishlistIds.includes(String(product.id)) ? 'is-liked' : ''}`}
                          aria-label={
                            wishlistIds.includes(String(product.id))
                              ? `นำ ${product.name} ออกจากรายการโปรด`
                              : `เพิ่ม ${product.name} ในรายการโปรด`
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleWishlist(product);
                          }}
                        >
                          <IconHeart filled={wishlistIds.includes(String(product.id))} size={16} />
                        </button>

                        {imgs.length > 1 && hoverAngle[product.id] !== undefined && (
                          <div className="angle-bars">
                            {imgs.map((_, idx) => (
                              <span
                                key={idx}
                                className={`angle-bar ${currentIdx === idx ? 'active' : ''}`}
                              />
                            ))}
                          </div>
                        )}

                        {!isOutOfStock && (
                          <div
                            className="quick-add-panel"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="quick-add-caption">
                              <span className="qa-label">QUICK ADD</span>
                              <span className="qa-measure">{activeHint}</span>
                            </div>
                            <div className="quick-add-sizes">
                              {sizeOptions.map((sz) => (
                                <button
                                  key={sz}
                                  type="button"
                                  className="qa-size-btn"
                                  onMouseEnter={() =>
                                    setCardHoverSize((prev) => ({ ...prev, [product.id]: sz }))
                                  }
                                  onFocus={() =>
                                    setCardHoverSize((prev) => ({ ...prev, [product.id]: sz }))
                                  }
                                  onClick={() => addToCart(product, sz)}
                                >
                                  {sz}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <div
                        className="product-meta"
                        onClick={() => openQuickView(product)}
                      >
                        {catLabel && <div className="product-cat">{catLabel}</div>}
                        <h3 className="product-title">{product.name}</h3>
                        <div className="product-price">
                          ฿{Number(product.price).toLocaleString()}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            <section className="service-strip">
              <div className="service-item">
                <div className="service-title">ชำระเงินได้ 2 ช่องทาง</div>
                <div className="service-desc">รองรับ QR PromptPay ยืนยันในระบบรอ Admin ตรวจ และเก็บเงินปลายทาง (COD)</div>
              </div>
              <div className="service-item">
                <div className="service-title">ติดตามการสั่งซื้อของคุณ</div>
                <div className="service-desc">สั่งซื้อเสร็จระบบพาเข้าหน้าการสั่งซื้อของคุณ พร้อมอัปเดตสถานะและเลขพัสดุ</div>
              </div>
              <div className="service-item">
                <div className="service-title">ตารางขนาดชัดเจน</div>
                <div className="service-desc">แสดงรอบอกและรอบเอวก่อนเลือกไซส์ทั้งหน้าสินค้าและในถุงช้อปปิ้ง</div>
              </div>
            </section>
          </>
        ) : view === 'orders' ? (
          <div className="page-narrow orders-page">
            <div className="surface-card">
              <div className="my-orders-header">
                <div>
                  <div className="section-kicker">YOUR ORDERS</div>
                  <h2 className="page-title" style={{ marginBottom: '4px' }}>การสั่งซื้อของคุณ</h2>
                  <p className="muted-meta" style={{ margin: 0 }}>
                    แสดงเฉพาะคำสั่งซื้อที่สั่งจากเบราว์เซอร์นี้ พร้อมดึงสถานะล่าสุดจากร้านค้า
                  </p>
                </div>

                {myOrderRefs.length > 0 && (
                  <div className="table-actions">
                    <button
                      type="button"
                      className="btn-inline"
                      disabled={myOrdersLoading}
                      onClick={() => refreshMyOrders()}
                    >
                      {myOrdersLoading ? 'กำลังอัปเดต...' : 'รีเฟรชสถานะ'}
                    </button>
                  </div>
                )}
              </div>

              {myOrderRefs.length === 0 ? (
                <div className="empty-orders-box">
                  <div className="empty-orders-title">ยังไม่มีประวัติคำสั่งซื้อในเบราว์เซอร์นี้</div>
                  <p className="muted-meta" style={{ margin: '6px 0 18px' }}>
                    เมื่อสั่งซื้อสินค้าเสร็จ ระบบจะบันทึกและพาเข้ามาติดตามสถานะที่หน้านี้อัตโนมัติ
                  </p>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => setView('store')}
                  >
                    เลือกซื้อสินค้า
                  </button>
                </div>
              ) : (
                <div className="my-orders-list">
                  {myOrderRefs.map((ref) => {
                    const entry = myOrdersData.find((d) => String(d.ref.id) === String(ref.id));
                    const liveOrder = entry?.order || null;
                    const errText = entry?.error || '';
                    const isOpen = String(expandedMyOrderId) === String(ref.id);
                    const displayStatus = liveOrder?.status || 'SYNCING';
                    const displayTotal = liveOrder?.total_price ?? ref.total_price;
                    const displayDate = formatOrderDate(liveOrder?.created_at || ref.created_at);

                    return (
                      <section className={`my-order-card ${isOpen ? 'is-open' : ''}`} key={ref.id}>
                        <button
                          type="button"
                          className="my-order-head"
                          onClick={() =>
                            setExpandedMyOrderId((prev) =>
                              String(prev) === String(ref.id) ? null : String(ref.id)
                            )
                          }
                        >
                          <div className="my-order-head-left">
                            <span className="my-order-id">ORDER #{ref.id}</span>
                            {displayDate && <span className="muted-meta">{displayDate}</span>}
                          </div>

                          <div className="my-order-head-right">
                            <span className="my-order-total">
                              ฿{Number(displayTotal || 0).toLocaleString()}
                            </span>
                            <span
                              className={`pill-badge status-${
                                liveOrder ? liveOrder.status.toLowerCase() : 'pending'
                              }`}
                            >
                              {displayStatus === 'SYNCING'
                                ? myOrdersLoading
                                  ? 'กำลังโหลด...'
                                  : errText
                                    ? 'ไม่พบข้อมูล'
                                    : 'รออัปเดต'
                                : displayStatus}
                            </span>
                            <IconChevron open={isOpen} />
                          </div>
                        </button>

                        {isOpen && (
                          <div className="my-order-body">
                            {errText ? (
                              <div className="alert-error" style={{ marginTop: 0 }}>
                                {errText}
                              </div>
                            ) : !liveOrder ? (
                              <div className="muted-meta" style={{ padding: '12px 0' }}>
                                กำลังดึงรายละเอียดคำสั่งซื้อล่าสุด...
                              </div>
                            ) : (
                              <>
                                <div className="muted-meta" style={{ marginBottom: '16px' }}>
                                  ผู้รับ: <strong>{liveOrder.customer_name_masked}</strong>
                                </div>

                                {liveOrder.status === 'CANCELLED' || liveOrder.status === 'LOST' ? (
                                  <div className="alert-error" style={{ marginTop: 0, marginBottom: '16px' }}>
                                    {liveOrder.status === 'CANCELLED'
                                      ? `คำสั่งซื้อนี้ถูกยกเลิก: ${liveOrder.cancel_reason || 'ยกเลิกโดยร้านค้า'}`
                                      : `พัสดุสูญหาย: ${liveOrder.loss_reason || 'กรุณาติดต่อร้านค้าเพื่อติดตามพัสดุ'}`}
                                  </div>
                                ) : (
                                  <div className="progress-steps">
                                    {[
                                      { num: 1, label: 'รับคำสั่งซื้อ' },
                                      {
                                        num: 2,
                                        label:
                                          liveOrder.payment_method === 'COD'
                                            ? 'ยืนยันออเดอร์'
                                            : 'รอ Admin ยืนยันยอด',
                                      },
                                      { num: 3, label: 'จัดส่งแล้ว' },
                                    ].map((step) => {
                                      const done = getTrackStep(liveOrder.status) >= step.num;
                                      return (
                                        <div
                                          className={`progress-step ${done ? 'done' : ''}`}
                                          key={step.num}
                                        >
                                          <div className="step-circle">{done ? '✓' : step.num}</div>
                                          <div className="step-label">{step.label}</div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}

                                <div className="info-box">
                                  <div>
                                    <strong>วิธีชำระเงิน:</strong>{' '}
                                    {liveOrder.payment_method === 'QR'
                                      ? 'โอนผ่าน QR PromptPay'
                                      : 'เก็บเงินปลายทาง (COD)'}
                                  </div>
                                  <div className="muted-meta" style={{ marginTop: '4px' }}>
                                    {getTrackStatusNote(liveOrder)}
                                  </div>
                                </div>

                                {liveOrder.tracking_number && (
                                  <div className="info-box">
                                    <div className="info-box-head">
                                      <h4>ข้อมูลการจัดส่งพัสดุ</h4>
                                      <button
                                        type="button"
                                        className="btn-inline"
                                        onClick={() =>
                                          handleCopyTracking(liveOrder.id, liveOrder.tracking_number)
                                        }
                                      >
                                        {copiedTrackingId === String(liveOrder.id)
                                          ? 'คัดลอกแล้ว'
                                          : 'คัดลอกเลขพัสดุ'}
                                      </button>
                                    </div>
                                    <div className="muted-meta">
                                      ขนส่ง:{' '}
                                      <strong>{liveOrder.shipping_carrier || 'ไม่ระบุ'}</strong>
                                    </div>
                                    <div className="tracking-code">{liveOrder.tracking_number}</div>
                                    {formatOrderDate(liveOrder.shipped_at) && (
                                      <div className="muted-meta">
                                        ส่งเมื่อ: {formatOrderDate(liveOrder.shipped_at)}
                                      </div>
                                    )}
                                  </div>
                                )}

                                <h4 className="sub-heading">
                                  รายการสินค้า ({(liveOrder.items || []).length} รายการ)
                                </h4>
                                <div className="line-items">
                                  {(liveOrder.items || []).map((item) => (
                                    <div className="line-item" key={item.id}>
                                      {item.product_image ? (
                                        <img
                                          src={
                                            getProductImages(item.product_image)[0] ||
                                            item.product_image
                                          }
                                          alt={item.product_name}
                                          className="line-item-thumb"
                                        />
                                      ) : (
                                        <div className="line-item-thumb" />
                                      )}
                                      <div className="line-item-info">
                                        <div className="line-item-name">{item.product_name}</div>
                                        <div className="muted-meta">
                                          {item.size && (
                                            <span className="size-tag">{item.size}</span>
                                          )}
                                          ฿{Number(item.price).toLocaleString()} × {item.quantity}
                                        </div>
                                      </div>
                                      <div className="line-item-total">
                                        ฿{Number(item.total).toLocaleString()}
                                      </div>
                                    </div>
                                  ))}
                                </div>

                                <div className="summary-total-row">
                                  <span>ยอดรวมทั้งหมด</span>
                                  <strong>฿{Number(liveOrder.total_price).toLocaleString()}</strong>
                                </div>
                              </>
                            )}

                            <div className="my-order-foot">
                              <button
                                type="button"
                                className="text-link-btn"
                                onClick={() => removeMyOrderRef(ref.id)}
                              >
                                ซ่อนออกจากรายการในเครื่องนี้
                              </button>
                            </div>
                          </div>
                        )}
                      </section>
                    );
                  })}
                </div>
              )}

              {/* ส่วนรองสำหรับกรณีเปลี่ยนเครื่องหรือล้างเบราว์เซอร์ */}
              <div className="verify-other-device">
                <button
                  type="button"
                  className="text-link-btn"
                  onClick={() => {
                    setShowVerifyOrderForm((prev) => !prev);
                    setTrackError('');
                  }}
                >
                  {showVerifyOrderForm
                    ? 'ปิดฟอร์มดึงคำสั่งซื้อ'
                    : 'เคยสั่งซื้อจากเครื่องอื่น? ยืนยันเพื่อดึงคำสั่งซื้อของคุณ'}
                </button>

                {showVerifyOrderForm && (
                  <form className="clean-form" style={{ marginTop: '14px' }} onSubmit={handleVerifyExistingOrder}>
                    <div className="form-row-2">
                      <input
                        type="text"
                        placeholder="เลขที่ออเดอร์ เช่น #2 หรือ 2"
                        value={trackOrderId}
                        onChange={(e) => setTrackOrderId(e.target.value)}
                        required
                      />
                      <input
                        type="tel"
                        placeholder="เบอร์โทรศัพท์ที่ใช้สั่งซื้อ"
                        value={trackPhone}
                        onChange={(e) => setTrackPhone(e.target.value)}
                        required
                      />
                    </div>
                    {trackError && <div className="alert-error" style={{ marginTop: 0 }}>{trackError}</div>}
                    <button type="submit" className="btn-outline full" disabled={trackLoading}>
                      {trackLoading ? 'กำลังยืนยัน...' : 'ยืนยันและเพิ่มเข้ารายการของฉัน'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        ) : view === 'wishlist' ? (
          <div className="wishlist-page">
            <div className="catalog-toolbar" style={{ marginBottom: '26px' }}>
              <div>
                <div className="section-kicker">SAVED ARCHIVE</div>
                <h2 className="page-title" style={{ marginBottom: '4px' }}>
                  รายการโปรด ({wishlistProducts.length})
                </h2>
                <p className="muted-meta" style={{ margin: 0 }}>
                  สินค้าที่คุณกดหัวใจเก็บไว้สำหรับเลือกซื้อภายหลัง
                </p>
              </div>
              <button
                type="button"
                className="btn-outline"
                onClick={() => setView('store')}
              >
                กลับไปหน้าร้าน
              </button>
            </div>

            {wishlistProducts.length === 0 ? (
              <div className="empty-orders-box">
                <div className="empty-orders-title">ยังไม่มีสินค้าในรายการโปรด</div>
                <p className="muted-meta" style={{ margin: '6px 0 18px' }}>
                  กดปุ่มหัวใจบนรูปสินค้าที่ชอบ เพื่อบันทึกไว้ที่นี่
                </p>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => setView('store')}
                >
                  ไปเลือกชมสินค้า
                </button>
              </div>
            ) : (
              <div className="product-grid">
                {wishlistProducts.map((product, idx) => {
                  const imgs = getProductImages(product.image_url);
                  const activeSrc = imgs[0];
                  const sizeOptions = getSizeOptionsForProduct(product);
                  const catLabel = getCategoryName(product.category_id);
                  const isOutOfStock = product.stock_quantity <= 0;
                  const hoveredSize = cardHoverSize[product.id];
                  const activeHint = hoveredSize
                    ? `${hoveredSize} · ${getSizeMeasurement(hoveredSize)}`
                    : 'กดไซส์เพื่อเพิ่มลงถุงทันที';

                  return (
                    <article
                      className={`product-card${isOutOfStock ? ' is-soldout' : ''}`}
                      key={`wish-${product.id}`}
                      style={{ '--card-delay': `${idx * 45}ms` }}
                    >
                      <div className="product-media" onClick={() => openQuickView(product)}>
                        {activeSrc ? (
                          <img src={activeSrc} alt={product.name} draggable={false} className="product-photo" />
                        ) : (
                          <div className="product-no-photo">NO IMAGE</div>
                        )}

                        {isOutOfStock && (
                          <span className="media-badge soldout">
                            <span className="signal-dot" aria-hidden="true" />
                            <span>SOLD OUT</span>
                          </span>
                        )}

                        <button
                          type="button"
                          className="wishlist-card-btn is-liked"
                          aria-label={`นำ ${product.name} ออกจากรายการโปรด`}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleWishlist(product);
                          }}
                        >
                          <IconHeart filled size={16} />
                        </button>

                        {!isOutOfStock && (
                          <div className="quick-add-panel" onClick={(e) => e.stopPropagation()}>
                            <div className="quick-add-caption">
                              <span className="qa-label">QUICK ADD</span>
                              <span className="qa-measure">{activeHint}</span>
                            </div>
                            <div className="quick-add-sizes">
                              {sizeOptions.map((sz) => (
                                <button
                                  key={sz}
                                  type="button"
                                  className="qa-size-btn"
                                  onMouseEnter={() =>
                                    setCardHoverSize((prev) => ({ ...prev, [product.id]: sz }))
                                  }
                                  onClick={() => addToCart(product, sz)}
                                >
                                  {sz}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="product-meta" onClick={() => openQuickView(product)}>
                        {catLabel && <div className="product-cat">{catLabel}</div>}
                        <h3 className="product-title">{product.name}</h3>
                        <div className="product-price">฿{Number(product.price).toLocaleString()}</div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : !adminToken ? (
          <div className="page-narrow">
            <div className="surface-card">
              <div className="section-kicker">PRIVATE ACCESS</div>
              <h2 className="page-title">ADMIN LOGIN</h2>
              <p className="page-sub">เฉพาะผู้ดูแลระบบที่ได้รับสิทธิ์เท่านั้น</p>

              {loginError && <div className="alert-error" style={{ marginBottom: '12px' }}>{loginError}</div>}

              <form className="clean-form" onSubmit={handleAdminLogin}>
                <input
                  type="text"
                  placeholder="ชื่อผู้ใช้ (Username)"
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  autoComplete="username"
                  required
                />
                <div className="password-field">
                  <input
                    type={showLoginPassword ? 'text' : 'password'}
                    placeholder="รหัสผ่าน (Password)"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                    aria-label={showLoginPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                    title={showLoginPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                  >
                    <IconEye open={showLoginPassword} />
                  </button>
                </div>
                <button type="submit" className="btn-primary full" disabled={loginLoading}>
                  {loginLoading ? 'กำลังตรวจสอบ...' : 'เข้าสู่ระบบ'}
                </button>
                <button
                  type="button"
                  className="btn-outline full"
                  onClick={exitAdminToStore}
                >
                  กลับหน้าร้าน
                </button>
              </form>
            </div>
          </div>
        ) : (
          <div className="admin-shell">
            <div className="admin-topbar">
              <div className="category-tabs">
                <button
                  className={`cat-tab ${adminTab === 'products' ? 'active' : ''}`}
                  onClick={() => setAdminTab('products')}
                >
                  สินค้า ({products.length})
                </button>
                <button
                  className={`cat-tab ${adminTab === 'orders' ? 'active' : ''}`}
                  onClick={() => {
                    setAdminTab('orders');
                    fetchOrders();
                  }}
                >
                  คำสั่งซื้อ ({orders.length})
                </button>
                <button
                  className={`cat-tab ${adminTab === 'inventory' ? 'active' : ''}`}
                  onClick={() => setAdminTab('inventory')}
                >
                  ตรวจสต็อกสูญหาย
                </button>
              </div>

              <div className="admin-user-actions">
                <span className="muted-meta">ADMIN: {adminUser || 'ACTIVE'}</span>
                <button type="button" className="btn-inline" onClick={() => setIsApiOpen(true)}>
                  {'</> API'}
                </button>
                <button type="button" className="btn-danger-outline" onClick={handleAdminLogout}>
                  LOGOUT
                </button>
              </div>
            </div>

            {/* สรุปภาพรวมยอดขายและสต็อก (Admin Dashboard Summary) */}
            <div className="admin-summary-grid">
              <div className="summary-kpi-card">
                <div className="kpi-label">ยอดขายยืนยันแล้ว (PAID + SHIPPED)</div>
                <div className="kpi-value">฿{totalRevenue.toLocaleString()}</div>
                <div className="kpi-sub">
                  วันนี้ ฿{todayRevenue.toLocaleString()} · {confirmedOrders.length} ออเดอร์
                </div>
              </div>

              <button
                type="button"
                className="summary-kpi-card interactive"
                onClick={() => {
                  setAdminTab('orders');
                  setOrderFilter(orderCounts.WAITING_ADMIN > 0 ? 'WAITING_ADMIN' : 'PENDING');
                }}
              >
                <div className="kpi-label">รอตรวจสอบ / รอดำเนินการ</div>
                <div className="kpi-value">
                  {orderCounts.WAITING_ADMIN > 0
                    ? `${orderCounts.WAITING_ADMIN} รอตรวจสลิป`
                    : `${orderCounts.PENDING} ออเดอร์`}
                </div>
                <div className="kpi-sub">
                  PENDING {orderCounts.PENDING} · มูลค่า ฿{pendingCodRevenue.toLocaleString()}
                </div>
              </button>

              <button
                type="button"
                className="summary-kpi-card interactive"
                onClick={() => {
                  setAdminTab('orders');
                  setOrderFilter('SHIPPED');
                }}
              >
                <div className="kpi-label">การจัดส่งและสถานะอื่น</div>
                <div className="kpi-value">จัดส่งแล้ว {orderCounts.SHIPPED}</div>
                <div className="kpi-sub">
                  สูญหาย {orderCounts.LOST} · ยกเลิก {orderCounts.CANCELLED}
                </div>
              </button>

              <button
                type="button"
                className="summary-kpi-card interactive"
                onClick={() => {
                  setAdminTab('products');
                  setAdminProductStockFilter(
                    adminProductCounts.OUT_OF_STOCK > 0
                      ? 'OUT_OF_STOCK'
                      : adminProductCounts.LOW_STOCK > 0
                        ? 'LOW_STOCK'
                        : 'ALL'
                  );
                }}
              >
                <div className="kpi-label">สถานะคลังสินค้า</div>
                <div className="kpi-value">{products.length} รายการ</div>
                <div className="kpi-sub">
                  <span className={adminProductCounts.LOW_STOCK > 0 ? 'kpi-warn' : ''}>
                    ใกล้หมด {adminProductCounts.LOW_STOCK}
                  </span>
                  {' · '}
                  <span className={adminProductCounts.OUT_OF_STOCK > 0 ? 'kpi-danger' : ''}>
                    หมดสต็อก {adminProductCounts.OUT_OF_STOCK}
                  </span>
                </div>
              </button>
            </div>

            {adminTab === 'products' ? (
              <div className="admin-layout">
                <div className="surface-card">
                  <div className="info-box">
                    <h4 style={{ margin: '0 0 10px' }}>เพิ่มหมวดหมู่สินค้า</h4>
                    <form className="form-row-2" onSubmit={handleCreateCategory}>
                      <input
                        type="text"
                        maxLength="50"
                        placeholder="ชื่อหมวดหมู่ เช่น Shoes"
                        value={categoryName}
                        onChange={(e) => setCategoryName(e.target.value)}
                        required
                      />
                      <button type="submit" className="btn-outline" disabled={categorySaving}>
                        {categorySaving ? 'กำลังบันทึก...' : 'เพิ่มหมวดหมู่'}
                      </button>
                    </form>
                    <div className="muted-meta" style={{ marginTop: '8px' }}>
                      หมวดหมู่ปัจจุบัน: {categories.map((category) => category.name).join(', ')}
                    </div>
                  </div>
                  <h3 className="card-heading">
                    {editingId ? `แก้ไขสินค้า #${editingId}` : 'เพิ่มสินค้าใหม่'}
                  </h3>
                  <form className="clean-form" onSubmit={handleSaveProduct}>
                    <input
                      type="text"
                      placeholder="ชื่อสินค้า"
                      value={prodName}
                      onChange={(e) => setProdName(e.target.value)}
                      required
                    />
                    <select
                      value={prodCat}
                      onChange={(e) => setProdCat(e.target.value)}
                      required
                    >
                      {categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                    <div className="form-row-2">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="ราคา (บาท)"
                        value={prodPrice}
                        onChange={(e) => setProdPrice(e.target.value)}
                        required
                      />
                      <input
                        type="number"
                        min="0"
                        step="1"
                        placeholder="จำนวนสต็อก"
                        value={prodStock}
                        onChange={(e) => setProdStock(e.target.value)}
                        required
                      />
                    </div>
                    <input
                      type="text"
                      placeholder="ลิงก์รูปภาพ (คั่นด้วย , สูงสุด 4 มุม)"
                      value={prodImg}
                      onChange={(e) => setProdImg(e.target.value)}
                    />
                    <textarea
                      rows="3"
                      placeholder="รายละเอียดสินค้า"
                      value={prodDesc}
                      onChange={(e) => setProdDesc(e.target.value)}
                    />
                    <button type="submit" className="btn-primary full">
                      {editingId ? 'บันทึกการแก้ไข' : 'บันทึกสินค้า'}
                    </button>
                    {editingId && (
                      <button
                        type="button"
                        className="btn-outline full"
                        onClick={resetProductForm}
                      >
                        ยกเลิกการแก้ไข
                      </button>
                    )}
                  </form>
                </div>

                <div className="surface-card table-scroll">
                  <div className="info-box-head" style={{ marginBottom: '12px' }}>
                    <h3 className="card-heading" style={{ margin: 0 }}>
                      สินค้าทั้งหมดในระบบ ({adminFilteredProducts.length})
                    </h3>
                    <select
                      className="table-select"
                      aria-label="เรียงลำดับสินค้าในระบบ"
                      value={adminProductSort}
                      onChange={(e) => setAdminProductSort(e.target.value)}
                    >
                      <option value="default">เรียงตาม: ค่าเริ่มต้น</option>
                      <option value="stock_asc">สต็อก: น้อย → มาก</option>
                      <option value="price_asc">ราคา: ต่ำ → สูง</option>
                      <option value="price_desc">ราคา: สูง → ต่ำ</option>
                      <option value="name_asc">ชื่อสินค้า: A → Z</option>
                    </select>
                  </div>

                  <div className="filter-pills" style={{ marginBottom: '14px' }}>
                    {[
                      { key: 'ALL', label: `ทั้งหมด (${adminProductCounts.ALL})` },
                      { key: 'IN_STOCK', label: `พร้อมส่ง (${adminProductCounts.IN_STOCK})` },
                      { key: 'LOW_STOCK', label: `ใกล้หมด ≤5 (${adminProductCounts.LOW_STOCK})` },
                      { key: 'OUT_OF_STOCK', label: `สินค้าหมด (${adminProductCounts.OUT_OF_STOCK})` },
                    ].map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        className={`filter-pill ${adminProductStockFilter === tab.key ? 'active' : ''}`}
                        onClick={() => setAdminProductStockFilter(tab.key)}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>รูป</th>
                        <th>ชื่อสินค้า</th>
                        <th>ราคา</th>
                        <th>สต็อก</th>
                        <th>จัดการ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {adminFilteredProducts.length === 0 ? (
                        <tr>
                          <td colSpan="5" className="muted-meta" style={{ textAlign: 'center', padding: '24px' }}>
                            ไม่พบสินค้าในเงื่อนไขที่เลือก
                          </td>
                        </tr>
                      ) : (
                        adminFilteredProducts.map((p) => {
                          const firstImg = getProductImages(p.image_url)[0];
                          const qty = Number(p.stock_quantity);
                          return (
                            <tr key={p.id}>
                              <td>
                                {firstImg ? (
                                  <img src={firstImg} alt={p.name} className="table-thumb" />
                                ) : (
                                  <div className="table-thumb" />
                                )}
                              </td>
                              <td className="fw-medium">{p.name}</td>
                              <td>฿{Number(p.price).toLocaleString()}</td>
                              <td>
                                <span
                                  className={
                                    qty <= 0
                                      ? 'kpi-danger fw-medium'
                                      : qty <= 5
                                        ? 'kpi-warn fw-medium'
                                        : ''
                                  }
                                >
                                  {qty}
                                </span>
                              </td>
                              <td>
                                <div className="table-actions">
                                  <button
                                    type="button"
                                    className="btn-inline"
                                    onClick={() => startEditProduct(p)}
                                  >
                                    แก้ไข
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-danger-outline"
                                    onClick={() => handleDeleteProduct(p.id, p.name)}
                                  >
                                    ลบ
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : adminTab === 'orders' ? (
              <div className="surface-card table-scroll">
                <div className="info-box-head" style={{ marginBottom: '16px' }}>
                  <h3 className="card-heading" style={{ margin: 0 }}>รายการคำสั่งซื้อล่าสุด</h3>
                  <button
                    type="button"
                    className="btn-inline"
                    onClick={fetchOrders}
                    disabled={ordersLoading}
                  >
                    {ordersLoading ? 'กำลังโหลด...' : 'รีเฟรช'}
                  </button>
                </div>

                <div className="orders-toolbar">
                  <div className="filter-pills">
                    {[
                      { key: 'ALL', label: `ALL (${orderCounts.ALL})` },
                      { key: 'WAITING_ADMIN', label: `รอ Admin ตรวจ (${orderCounts.WAITING_ADMIN})` },
                      { key: 'PENDING', label: `PENDING (${orderCounts.PENDING})` },
                      { key: 'PAID', label: `PAID (${orderCounts.PAID})` },
                      { key: 'SHIPPED', label: `SHIPPED (${orderCounts.SHIPPED})` },
                      { key: 'LOST', label: `พัสดุสูญหาย (${orderCounts.LOST})` },
                      { key: 'CANCELLED', label: `CANCELLED (${orderCounts.CANCELLED})` },
                    ].map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        className={`filter-pill ${orderFilter === tab.key ? 'active' : ''}`}
                        onClick={() => setOrderFilter(tab.key)}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <input
                    type="text"
                    className="orders-search"
                    placeholder="ค้นหา #ID / ชื่อ / เบอร์ / เลขพัสดุ..."
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                  />
                </div>

                {filteredOrders.length === 0 ? (
                  <div className="state-message">
                    {orders.length === 0
                      ? 'ยังไม่มีคำสั่งซื้อเข้ามา'
                      : 'ไม่พบคำสั่งซื้อที่ตรงกับเงื่อนไขที่เลือก'}
                  </div>
                ) : (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>ผู้รับ</th>
                        <th>เบอร์โทร</th>
                        <th>จำนวน</th>
                        <th>ชำระเงิน</th>
                        <th>QR</th>
                        <th>ยอดรวม</th>
                        <th>สถานะ</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredOrders.map((o) => {
                        const qtyCount = (o.items || []).reduce(
                          (sum, item) => sum + Number(item.quantity || 0),
                          0
                        );
                        return (
                          <tr key={o.id}>
                            <td className="fw-medium">#{o.id}</td>
                            <td>{o.customer_name}</td>
                            <td>{o.customer_phone}</td>
                            <td>{qtyCount > 0 ? `${qtyCount} ชิ้น` : '-'}</td>
                            <td>{o.payment_method}</td>
                            <td>{renderPaymentBadge(o)}</td>
                            <td className="fw-medium">฿{Number(o.total_price).toLocaleString()}</td>
                            <td>
                              <select
                                className="table-select"
                                value={o.status}
                                onChange={(e) => handleUpdateOrderStatus(o.id, e.target.value)}
                              >
                                <option value="PENDING">PENDING</option>
                                <option value="PAID">PAID</option>
                                <option value="SHIPPED">SHIPPED</option>
                                <option value="LOST">LOST</option>
                                <option value="CANCELLED">CANCELLED</option>
                              </select>
                              {(o.cancel_reason || o.loss_reason) && (
                                <div className="tracking-mini">
                                  {o.cancel_reason || o.loss_reason}
                                </div>
                              )}
                              {o.tracking_number && (
                                <div className="tracking-mini" title={o.shipping_carrier || ''}>
                                  {o.tracking_number}
                                </div>
                              )}
                            </td>
                            <td>
                              <div className="table-actions">
                                <button
                                  type="button"
                                  className="btn-inline"
                                  onClick={() => openOrderModal(o)}
                                >
                                  รายละเอียด
                                </button>
                                <button
                                  type="button"
                                  className="btn-danger-outline"
                                  onClick={() => handleDeleteOrder(o)}
                                >
                                  ลบ
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            ) : (
              <div className="admin-layout">
                <div className="surface-card">
                  <h3 className="card-heading">บันทึกสินค้าหาย / เสียหาย</h3>
                  <p className="muted-meta">
                    การบันทึกจะลดจำนวนสต็อกทันที และเก็บผู้บันทึกกับเหตุผลไว้ในประวัติ
                  </p>
                  <form className="clean-form" onSubmit={handleRecordInventoryLoss}>
                    <select
                      value={lossProductId}
                      onChange={(e) => setLossProductId(e.target.value)}
                      required
                    >
                      <option value="">เลือกสินค้า</option>
                      {products.map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.name} (เหลือ {product.stock_quantity})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      placeholder="จำนวนที่หาย/เสียหาย"
                      value={lossQuantity}
                      onChange={(e) => setLossQuantity(e.target.value)}
                      required
                    />
                    <textarea
                      rows="3"
                      maxLength="500"
                      placeholder="สาเหตุ/รายละเอียด"
                      value={lossReason}
                      onChange={(e) => setLossReason(e.target.value)}
                      required
                    />
                    <button type="submit" className="btn-primary full" disabled={lossSaving}>
                      {lossSaving ? 'กำลังบันทึก...' : 'บันทึกและปรับสต็อก'}
                    </button>
                  </form>
                </div>

                <div className="surface-card table-scroll">
                  <div className="info-box-head" style={{ marginBottom: '16px' }}>
                    <h3 className="card-heading" style={{ margin: 0 }}>ประวัติสินค้าสูญหาย</h3>
                    <button
                      type="button"
                      className="btn-inline"
                      onClick={fetchInventoryLosses}
                      disabled={inventoryLossesLoading}
                    >
                      {inventoryLossesLoading ? 'กำลังโหลด...' : 'รีเฟรช'}
                    </button>
                  </div>
                  {inventoryLosses.length === 0 ? (
                    <div className="state-message">
                      {inventoryLossesLoading ? 'กำลังโหลดประวัติ...' : 'ยังไม่มีรายการสินค้าสูญหาย'}
                    </div>
                  ) : (
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>เวลา</th>
                          <th>สินค้า</th>
                          <th>จำนวน</th>
                          <th>เหตุผล</th>
                          <th>ผู้บันทึก</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {inventoryLosses.map((loss) => (
                          <tr key={loss.id}>
                            <td>{formatOrderDate(loss.created_at)}</td>
                            <td>{loss.product_name}</td>
                            <td>{loss.quantity}</td>
                            <td>{loss.reason}</td>
                            <td>{loss.created_by}</td>
                            <td>
                              <button
                                type="button"
                                className="btn-danger-outline"
                                onClick={() => handleDeleteInventoryLoss(loss)}
                              >
                                ลบ
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Footer (เฉพาะหน้าร้าน — ไม่มีลิงก์ Admin) */}
      {view !== 'admin' && (
        <footer className="site-footer">
          <div className="footer-inner">
            <div>
              <div className="footer-brand">VOID®</div>
              <p className="footer-note">
                ร้านเสื้อผ้าสตรีทแวร์ทรง Oversized พร้อมตารางขนาดและหน้าติดตามคำสั่งซื้อของคุณออนไลน์
              </p>
            </div>
            <div>
              <div className="footer-heading">SHOP</div>
              <ul className="footer-links">
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('all');
                      scrollToCatalog();
                    }}
                  >
                    All Items
                  </button>
                </li>
                {categories.map((cat) => (
                  <li key={cat.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCategory(cat.id);
                        scrollToCatalog();
                      }}
                    >
                      {cat.name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <div className="footer-heading">SUPPORT</div>
              <ul className="footer-links">
                <li>
                  <button type="button" onClick={() => setView('orders')}>
                    การสั่งซื้อของคุณ
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => setIsSizeChartOpen(true)}>
                    Size Guide
                  </button>
                </li>
              </ul>
            </div>
            <div>
              <div className="footer-heading">PAYMENT</div>
              <p className="footer-note">PromptPay QR Code และเก็บเงินปลายทาง (COD)</p>
            </div>
          </div>
          <div className="footer-bottom">
            <span>VOID® STREETWEAR</span>
          </div>
        </footer>
      )}

      {/* Modal: Campaign 01 — Shop the Look (แยกชิ้น) */}
      {isLookbookOpen && (
        <div
          className="modal-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setIsLookbookOpen(false);
          }}
        >
          <div className="modal-box lookbook-modal" onMouseDown={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div className="section-kicker" style={{ marginBottom: '2px' }}>
                  VOID® ARCHIVE — CAMPAIGN 01
                </div>
                <h3>SHOP THE LOOK (แยกชิ้นได้อิสระ)</h3>
              </div>
              <button
                type="button"
                className="icon-action-btn"
                aria-label="Close"
                onClick={() => setIsLookbookOpen(false)}
              >
                <IconClose />
              </button>
            </div>

            <div className="modal-body">
              <p className="muted-meta" style={{ marginTop: 0, marginBottom: '16px' }}>
                เลือกซื้อแยกชิ้นและเลือกไซซ์เฉพาะแต่ละรายการได้ตามต้องการ
              </p>

              <div className="lookbook-list">
                {lookbookItems.map((item) => {
                  const thumb = getProductImages(item.image_url)[0];
                  const sizeOpts = getSizeOptionsForProduct(item);
                  const chosenSize = lookbookSizes[item.id] || getDefaultSize(item);
                  const inCartQty = getProductQtyInCart(cart, item.id);
                  const outOfStock = item.stock_quantity <= 0;
                  const maxReached = !outOfStock && inCartQty >= item.stock_quantity;

                  return (
                    <div className="lookbook-row" key={item.id}>
                      <div className="lookbook-thumb">
                        {thumb ? (
                          <img src={thumb} alt={item.name} />
                        ) : (
                          <div className="product-no-photo">NO IMAGE</div>
                        )}
                      </div>
                      <div className="lookbook-info">
                        <div className="lookbook-cat">{getCategoryName(item.category_id)}</div>
                        <div className="lookbook-name">{item.name}</div>
                        <div className="lookbook-price">฿{Number(item.price).toLocaleString()}</div>
                        <div className="lookbook-controls">
                          <select
                            className="bag-size-select"
                            style={{ marginBottom: 0 }}
                            value={chosenSize}
                            onChange={(e) =>
                              setLookbookSizes((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            disabled={outOfStock}
                          >
                            {sizeOpts.map((sz) => (
                              <option key={sz} value={sz}>
                                Size: {sz}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="btn-inline"
                            onClick={() => {
                              setIsLookbookOpen(false);
                              openQuickView(item);
                            }}
                          >
                            ดูรายละเอียด
                          </button>
                          <button
                            type="button"
                            className="btn-primary lookbook-add-btn"
                            disabled={outOfStock || maxReached}
                            onClick={() => addToCart(item, chosenSize)}
                          >
                            {outOfStock ? 'สินค้าหมด' : maxReached ? 'ครบสต็อกแล้ว' : 'ADD TO BAG'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal รายละเอียดสินค้า (Quick View) */}
      {quickViewProduct && (() => {
        const qImgs = getProductImages(quickViewProduct.image_url);
        const qActiveImg = qImgs[quickViewAngle] || qImgs[0];
        const qSizeOptions = getSizeOptionsForProduct(quickViewProduct);
        const qCat = getCategoryName(quickViewProduct.category_id);
        const qOutOfStock = quickViewProduct.stock_quantity <= 0;

        return (
          <div
            className="modal-overlay"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) closeQuickView();
            }}
          >
            <div className="modal-box quickview-modal" onMouseDown={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="modal-close-corner"
                aria-label="Close"
                onClick={closeQuickView}
              >
                <IconClose />
              </button>

              <div className="qv-media-col">
                <div className="qv-main-frame">
                  {qActiveImg ? (
                    <img src={qActiveImg} alt={quickViewProduct.name} className="qv-main-img" />
                  ) : (
                    <div className="product-no-photo">NO IMAGE</div>
                  )}
                </div>
                {qImgs.length > 1 && (
                  <div className="qv-thumbs">
                    {qImgs.map((src, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className={`qv-thumb-btn ${quickViewAngle === idx ? 'active' : ''}`}
                        onClick={() => setQuickViewAngle(idx)}
                      >
                        <img src={src} alt={`${quickViewProduct.name} angle ${idx + 1}`} />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="qv-info-col">
                {qCat && <div className="section-kicker">{qCat}</div>}
                <h2 className="qv-title">{quickViewProduct.name}</h2>
                <div className="qv-price">฿{Number(quickViewProduct.price).toLocaleString()}</div>

                <div className={`qv-stock ${qOutOfStock ? 'out' : ''}`}>
                  {qOutOfStock
                    ? 'สินค้าหมดชั่วคราว'
                    : `คงเหลือรวมในคลัง ${quickViewProduct.stock_quantity} ชิ้น`}
                </div>

                {quickViewProduct.description && (
                  <p className="qv-desc">{quickViewProduct.description}</p>
                )}

                <div className="qv-size-block">
                  <div className="qv-size-head">
                    <span>
                      SIZE: <strong>{quickViewSize}</strong>
                    </span>
                    <button
                      type="button"
                      className="text-link-btn"
                      onClick={() => setIsSizeChartOpen(true)}
                    >
                      ดูตารางไซส์เต็ม
                    </button>
                  </div>

                  <div className="qv-size-grid">
                    {qSizeOptions.map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        disabled={qOutOfStock}
                        className={`qv-size-btn ${quickViewSize === sz ? 'active' : ''}`}
                        onClick={() => {
                          setQuickViewSize(sz);
                          setSelectedSizes((prev) => ({ ...prev, [quickViewProduct.id]: sz }));
                        }}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>

                  {quickViewSize && getSizeMeasurement(quickViewSize) && (
                    <div className="qv-measure-note">
                      ขนาดโดยประมาณ: <strong>{getSizeMeasurement(quickViewSize)}</strong>
                    </div>
                  )}
                </div>

                <div className="qv-action-row">
                  <button
                    type="button"
                    className="btn-primary full"
                    disabled={qOutOfStock}
                    onClick={() => {
                      addToCart(quickViewProduct, quickViewSize);
                      closeQuickView();
                      setIsCartOpen(true);
                    }}
                  >
                    {qOutOfStock ? 'SOLD OUT' : `ADD TO BAG — ฿${Number(quickViewProduct.price).toLocaleString()}`}
                  </button>
                  <button
                    type="button"
                    className={`qv-wishlist-btn ${wishlistIds.includes(String(quickViewProduct.id)) ? 'is-liked' : ''}`}
                    aria-label="บันทึกในรายการโปรด"
                    onClick={() => toggleWishlist(quickViewProduct)}
                  >
                    <IconHeart filled={wishlistIds.includes(String(quickViewProduct.id))} size={18} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal ชำระเงินด้วย QR PromptPay */}
      {paymentModal && (
        <div className="modal-overlay">
          <div className="modal-box narrow-modal" onMouseDown={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3>ORDER #{paymentModal.orderId}</h3>
                <div className="muted-meta">
                  {paymentModal.orderStatus === 'PAID'
                    ? 'Admin ยืนยันยอดชำระแล้ว'
                    : paymentModal.orderStatus === 'LOST'
                      ? 'พัสดุสูญหาย'
                    : paymentModal.customerConfirmed
                      ? 'ลูกค้ายืนยันแล้ว กำลังรอ Admin ตรวจสอบ'
                    : paymentModal.expired
                      ? 'หมดเวลายืนยันและยกเลิกคำสั่งซื้อแล้ว'
                      : 'สแกน QR และกดยืนยันภายใน 240 วินาที'}
                </div>
              </div>
              <button type="button" className="icon-action-btn" onClick={handleClosePaymentModal}>
                <IconClose />
              </button>
            </div>

            {paymentModal.orderStatus === 'PAID' ? (
              <div className="slip-done-box">
                <h4>Admin ยืนยันยอดแล้ว</h4>
                <p className="muted-meta">
                  คำสั่งซื้อ <strong>#{paymentModal.orderId}</strong> ยอด{' '}
                  <strong>฿{Number(paymentModal.amount).toLocaleString()}</strong> ได้รับการยืนยันแล้ว
                </p>
                <button type="button" className="btn-primary full" onClick={goToOrdersFromPayment}>
                  ดูการสั่งซื้อของคุณ (#{paymentModal.orderId})
                </button>
              </div>
            ) : paymentModal.customerConfirmed ? (
              <div className="slip-done-box">
                <h4>รับคำยืนยันแล้ว</h4>
                <p className="muted-meta">
                  คำสั่งซื้อ <strong>#{paymentModal.orderId}</strong> ยอด{' '}
                  <strong>฿{Number(paymentModal.amount).toLocaleString()}</strong> กำลังรอ Admin ตรวจสอบ
                  ภายใน 35 วัน หากไม่มีการตรวจสอบ ระบบจะยกเลิกและคืนสต็อก
                </p>
                <button type="button" className="btn-primary full" onClick={goToOrdersFromPayment}>
                  ดูการสั่งซื้อของคุณ (#{paymentModal.orderId})
                </button>
              </div>
            ) : paymentModal.expired ? (
              <div className="slip-done-box">
                <h4>{paymentModal.orderStatus === 'LOST' ? 'พัสดุสูญหาย' : 'หมดเวลายืนยัน'}</h4>
                <p className="muted-meta">
                  {paymentModal.orderStatus === 'LOST'
                    ? `พัสดุของออเดอร์ #${paymentModal.orderId} สูญหาย: ${paymentModal.lossReason || 'กรุณาติดต่อร้านค้า'}`
                    : `ออเดอร์ #${paymentModal.orderId} ถูกยกเลิกและคืนสต็อกแล้ว${paymentModal.cancelReason ? ` เหตุผล: ${paymentModal.cancelReason}` : ''}`}
                </p>
                <button type="button" className="btn-primary full" onClick={goToOrdersFromPayment}>
                  ดูสถานะคำสั่งซื้อ
                </button>
              </div>
            ) : (
              <>
                <div className="qr-panel">
                  <div className="section-kicker">PROMPTPAY QR</div>
                  <div className="qr-payment-summary">
                    <div className="qr-amount-label">ยอดที่ต้องโอน</div>
                    <div className="qr-total">
                      ฿{Number(paymentModal.amount).toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </div>
                    <div className="qr-recipient">
                      ผู้รับเงิน <strong>{PROMPTPAY_RECIPIENT_NAME}</strong>
                    </div>
                    <div className={`qr-expiry ${paymentRemainingSeconds <= 60 ? 'urgent' : ''}`}>
                      {paymentRemainingSeconds > 0
                        ? <>เหลือเวลากดยืนยัน <strong>{paymentCountdown}</strong></>
                        : 'หมดเวลา ระบบกำลังตรวจสอบการยกเลิก'}
                    </div>
                  </div>
                  <img src={PROMPTPAY_QR_IMAGE} alt="Thai QR Payment PromptPay" className="qr-img" />
                  <p className="qr-payment-instructions">
                    QR นี้ไม่ใส่ยอดอัตโนมัติ กรุณากรอกยอดตามที่แสดงด้านบนในแอปธนาคาร
                    แล้วแนบรูปสลิปการโอนเงินด้านล่างก่อนกดยืนยัน
                  </p>
                </div>

                <form className="clean-form" onSubmit={handleConfirmQrPayment} style={{ marginTop: '16px' }}>
                  <div className="slip-upload-box">
                    <div className="slip-upload-head">
                      <span>แนบสลิปการโอนเงิน *</span>
                      {slipFileName && <span className="muted-meta">{slipFileName}</span>}
                    </div>
                    {slipPreviewData ? (
                      <div className="slip-upload-preview-wrap">
                        <img src={slipPreviewData} alt="ตัวอย่างสลิปที่แนบ" className="slip-upload-preview" />
                        <div className="slip-upload-actions">
                          <label className="btn-inline" style={{ cursor: 'pointer' }}>
                            เปลี่ยนรูปสลิป
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              hidden
                              onChange={handleSelectSlipFile}
                            />
                          </label>
                          <button
                            type="button"
                            className="btn-danger-outline"
                            onClick={() => {
                              setSlipPreviewData('');
                              setSlipFileName('');
                            }}
                          >
                            ลบรูป
                          </button>
                        </div>
                      </div>
                    ) : (
                      <label className="slip-dropzone">
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          hidden
                          onChange={handleSelectSlipFile}
                        />
                        <span className="slip-dropzone-title">
                          {slipProcessing ? 'กำลังประมวลผลรูปสลิป...' : '+ คลิกเพื่อเลือกรูปสลิปโอนเงิน'}
                        </span>
                        <span className="muted-meta">รองรับ JPG, PNG, WEBP (บันทึกลงฐานข้อมูลโดยตรง)</span>
                      </label>
                    )}
                  </div>

                  {paymentError && <div className="alert-error">{paymentError}</div>}
                  <button
                    type="submit"
                    className="btn-primary full"
                    disabled={paymentConfirming || slipProcessing || paymentRemainingSeconds <= 0}
                  >
                    {paymentConfirming ? 'กำลังส่งสลิปและยืนยัน...' : 'ส่งสลิปและยืนยันคำสั่งซื้อ'}
                  </button>
                  <button
                    type="button"
                    className="btn-outline full"
                    onClick={handleClosePaymentModal}
                  >
                    ไปหน้าการสั่งซื้อของคุณ
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal รายละเอียดคำสั่งซื้อ (Admin) */}
      {selectedOrder && (
        <div
          className="modal-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeOrderModal();
          }}
        >
          <div className="modal-box medium-modal" onMouseDown={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3>ORDER #{selectedOrder.id}</h3>
                {formatOrderDate(selectedOrder.created_at) && (
                  <div className="muted-meta">
                    สั่งเมื่อ: {formatOrderDate(selectedOrder.created_at)}
                  </div>
                )}
              </div>
              <button type="button" className="icon-action-btn" onClick={closeOrderModal}>
                <IconClose />
              </button>
            </div>

            <div className="info-box-head" style={{ marginBottom: '16px' }}>
              <span className="muted-meta">
                วิธีชำระเงิน:{' '}
                <strong>
                  {selectedOrder.payment_method === 'QR'
                    ? 'โอนผ่าน QR PromptPay'
                    : 'เก็บเงินปลายทาง (COD)'}
                </strong>
              </span>
              <select
                className="table-select"
                value={selectedOrder.status}
                onChange={(e) => handleUpdateOrderStatus(selectedOrder.id, e.target.value)}
              >
                <option value="PENDING">PENDING</option>
                <option value="PAID">PAID</option>
                <option value="SHIPPED">SHIPPED</option>
                <option value="LOST">LOST</option>
                <option value="CANCELLED">CANCELLED</option>
              </select>
            </div>

            {selectedOrder.payment_method === 'QR' && (
              <div className="info-box">
                <h4 style={{ margin: '0 0 6px' }}>การยืนยันชำระ QR</h4>
                {selectedOrder.customer_confirmed_at ? (
                  <div className="muted-meta">
                    ลูกค้ายืนยันแล้วเมื่อ {formatOrderDate(selectedOrder.customer_confirmed_at)} — ตรวจยอดจากช่องทางภายนอกก่อนเปลี่ยนเป็น PAID
                  </div>
                ) : selectedOrder.slip_url ? (
                  <div className="muted-meta">ออเดอร์เดิมมีสลิปแนบไว้ โปรดตรวจสอบสลิปก่อนยืนยัน</div>
                ) : (
                  <div className="muted-meta">
                    ลูกค้ายังไม่กดยืนยันการชำระเงิน
                    {selectedOrder.payment_expires_at
                      ? ` · หมดเวลา ${formatOrderDate(selectedOrder.payment_expires_at)}`
                      : ''}
                  </div>
                )}
              </div>
            )}

            {(selectedOrder.cancel_reason || selectedOrder.loss_reason) && (
              <div className="alert-error">
                {selectedOrder.cancel_reason
                  ? `ยกเลิก: ${selectedOrder.cancel_reason}`
                  : `พัสดุสูญหาย: ${selectedOrder.loss_reason}`}
              </div>
            )}

            <div className="info-box">
              <div className="info-box-head">
                <h4>ข้อมูลการจัดส่ง / เลขพัสดุ</h4>
                {selectedOrder.shipped_at && (
                  <span className="muted-meta">
                    ส่งเมื่อ: {formatOrderDate(selectedOrder.shipped_at)}
                  </span>
                )}
              </div>
              <div className="form-row-2" style={{ marginTop: '8px' }}>
                <input
                  type="text"
                  list="thai-carriers"
                  className="compact-input"
                  placeholder="บริษัทขนส่ง เช่น Flash Express"
                  value={trackingCarrierInput}
                  onChange={(e) => setTrackingCarrierInput(e.target.value)}
                />
                <datalist id="thai-carriers">
                  <option value="Flash Express" />
                  <option value="KEX Express (Kerry)" />
                  <option value="J&T Express" />
                  <option value="ไปรษณีย์ไทย (EMS)" />
                  <option value="SPX Express" />
                  <option value="Ninja Van" />
                </datalist>
                <input
                  type="text"
                  className="compact-input"
                  placeholder="เลขพัสดุ (Tracking Number)"
                  value={trackingNumberInput}
                  onChange={(e) => setTrackingNumberInput(e.target.value)}
                />
              </div>
              <div className="table-actions" style={{ marginTop: '10px' }}>
                <button
                  type="button"
                  className="btn-outline"
                  disabled={trackingSaving}
                  onClick={() => handleSaveTracking(selectedOrder.id)}
                >
                  {trackingSaving ? 'กำลังบันทึก...' : 'บันทึกเลขพัสดุ'}
                </button>
                {selectedOrder.status !== 'SHIPPED' && selectedOrder.status !== 'CANCELLED' && (
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={trackingSaving}
                    onClick={() => handleSaveTracking(selectedOrder.id, 'SHIPPED')}
                  >
                    บันทึก &amp; เปลี่ยนเป็น SHIPPED
                  </button>
                )}
              </div>
            </div>

            {selectedOrder.payment_method === 'QR' && (
              <div className="info-box">
                <div className="info-box-head">
                  <h4>หลักฐานการชำระเงิน</h4>
                  {renderPaymentBadge(selectedOrder)}
                </div>
                {!selectedOrder.slip_url ? (
                  <div className="muted-meta" style={{ marginTop: '6px' }}>
                    {selectedOrder.customer_confirmed_at
                      ? `ลูกค้ายืนยันการชำระเมื่อ ${formatOrderDate(selectedOrder.customer_confirmed_at)} กรุณาตรวจสอบยอดรับชำระก่อนยืนยันคำสั่งซื้อ`
                      : 'ไม่มีไฟล์สลิปแนบในคำสั่งซื้อนี้'}
                  </div>
                ) : adminSlipLoading ? (
                  <div className="muted-meta" style={{ marginTop: '6px' }}>กำลังโหลดรูปสลิป...</div>
                ) : adminSlipError ? (
                  <div className="alert-error" style={{ marginTop: '8px' }}>{adminSlipError}</div>
                ) : adminSlipUrl ? (
                  <>
                    <a href={adminSlipUrl} target="_blank" rel="noreferrer">
                      <img
                        src={adminSlipUrl}
                        alt={`สลิปคำสั่งซื้อ #${selectedOrder.id}`}
                        className="slip-preview"
                        style={{ marginTop: '10px' }}
                      />
                    </a>
                    <div className="muted-meta" style={{ marginTop: '6px' }}>
                      คลิกที่รูปเพื่อเปิดขนาดเต็ม
                      {selectedOrder.slip_uploaded_at
                        ? ` · แนบเมื่อ ${formatOrderDate(selectedOrder.slip_uploaded_at)}`
                        : ''}
                    </div>
                  </>
                ) : null}
              </div>
            )}

            <div className="info-box">
              <div className="info-box-head">
                <h4>ที่อยู่สำหรับจัดส่ง</h4>
                <button
                  type="button"
                  className="btn-inline"
                  onClick={() => handleCopyAddress(selectedOrder)}
                >
                  {copiedOrderId === selectedOrder.id ? 'คัดลอกแล้ว' : 'คัดลอกที่อยู่'}
                </button>
              </div>
              <pre className="address-pre">
                {`ผู้รับ: ${selectedOrder.customer_name}\nโทร: ${selectedOrder.customer_phone}\nที่อยู่: ${selectedOrder.shipping_address}`}
              </pre>
            </div>

            <h4 className="sub-heading">
              รายการสินค้า ({(selectedOrder.items || []).length} รายการ)
            </h4>
            <div className="line-items">
              {(selectedOrder.items || []).map((item) => (
                <div className="line-item" key={item.id}>
                  {item.product_image ? (
                    <img
                      src={getProductImages(item.product_image)[0] || item.product_image}
                      alt={item.product_name}
                      className="line-item-thumb"
                    />
                  ) : (
                    <div className="line-item-thumb" />
                  )}
                  <div className="line-item-info">
                    <div className="line-item-name">{item.product_name}</div>
                    <div className="muted-meta">
                      {item.size && <span className="size-tag">{item.size}</span>}
                      ฿{Number(item.price).toLocaleString()} × {item.quantity} ชิ้น
                    </div>
                  </div>
                  <div className="line-item-total">
                    ฿{Number(item.total).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>

            <div className="summary-total-row">
              <span>ยอดรวมทั้งหมด</span>
              <strong>฿{Number(selectedOrder.total_price).toLocaleString()}</strong>
            </div>
          </div>
        </div>
      )}

      {/* Drawer ถุงช้อปปิ้ง (BAG) */}
      {view !== 'admin' && isCartOpen && (
        <div
          className="drawer-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setIsCartOpen(false);
          }}
        >
          <aside className="bag-drawer" onMouseDown={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>BAG ({totalItems})</h3>
              <button
                type="button"
                className="icon-action-btn"
                onClick={() => {
                  playDrawerWhoosh(false);
                  setIsCartOpen(false);
                }}
              >
                <IconClose />
              </button>
            </div>

            {cart.length === 0 ? (
              <div className="state-message">
                ยังไม่มีสินค้าในถุงช้อปปิ้ง
                <button
                  type="button"
                  className="btn-outline"
                  style={{ marginTop: '14px' }}
                  onClick={() => {
                    setIsCartOpen(false);
                    scrollToCatalog();
                  }}
                >
                  เลือกซื้อสินค้า
                </button>
              </div>
            ) : (
              <>
                <div className="bag-list">
                  {cart.map((item) => {
                    const thumb = getProductImages(item.image_url)[0];
                    const itemSizeOptions = getSizeOptionsForProduct(item);
                    return (
                      <div className="bag-item" key={item.cartKey}>
                        <div className="bag-thumb-frame">
                          {thumb && <img src={thumb} alt={item.name} />}
                        </div>
                        <div className="bag-item-body">
                          <div className="bag-item-head">
                            <div className="bag-item-title">{item.name}</div>
                            <button
                              type="button"
                              className="bag-remove-btn"
                              onClick={() => removeFromCart(item.cartKey)}
                              aria-label={`ลบ ${item.name} ออกจากถุง`}
                              title="ลบออกจากถุง"
                            >
                              <IconTrash />
                            </button>
                          </div>
                          <select
                            className="bag-size-select"
                            value={item.size || getDefaultSize(item)}
                            onChange={(e) => updateCartItemSize(item.cartKey, e.target.value)}
                          >
                            {itemSizeOptions.map((sz) => {
                              const shortLabel = getSizeShortLabel(sz);
                              return (
                                <option key={sz} value={sz}>
                                  {shortLabel ? `Size: ${sz} (${shortLabel})` : `Size: ${sz}`}
                                </option>
                              );
                            })}
                          </select>
                          <div className="bag-item-foot">
                            <div className="qty-stepper">
                              <button
                                type="button"
                                onClick={() => updateQuantity(item.cartKey, -1)}
                              >
                                −
                              </button>
                              <span>{item.quantity}</span>
                              <button
                                type="button"
                                onClick={() => updateQuantity(item.cartKey, 1)}
                              >
                                +
                              </button>
                            </div>
                            <div className="bag-item-price">
                              ฿{(Number(item.price) * item.quantity).toLocaleString()}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <form
                  className="bag-checkout"
                  onSubmit={checkoutStep === 'details' ? handleContinueToPayment : handleCheckout}
                >
                  {checkoutStep === 'details' ? (
                    <>
                      <h4 className="sub-heading" style={{ marginTop: 0 }}>ข้อมูลจัดส่ง</h4>
                      <input
                        type="text"
                        placeholder="ชื่อ-นามสกุล ผู้รับ"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        required
                      />
                      <input
                        type="tel"
                        placeholder="เบอร์โทรศัพท์"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        required
                      />
                      <textarea
                        rows="2"
                        placeholder="ที่อยู่จัดส่ง"
                        value={shippingAddress}
                        onChange={(e) => setShippingAddress(e.target.value)}
                        required
                      />
                      <div className="summary-total-row">
                        <span>ยอดรวมสุทธิ</span>
                        <strong>฿{totalPrice.toLocaleString()}</strong>
                      </div>
                      <button type="submit" className="btn-primary full">
                        ตรวจสอบข้อมูลและเลือกวิธีชำระเงิน
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="info-box" style={{ marginBottom: 0 }}>
                        <div className="info-box-head">
                          <h4>ยืนยันข้อมูลจัดส่ง</h4>
                          <button
                            type="button"
                            className="btn-inline"
                            onClick={() => setCheckoutStep('details')}
                          >
                            แก้ไข
                          </button>
                        </div>
                        <pre className="address-pre">
                          {`ผู้รับ: ${customerName}\nโทร: ${customerPhone}\nที่อยู่: ${shippingAddress}`}
                        </pre>
                      </div>
                      <label className="sub-heading" htmlFor="checkout-payment-method">
                        เลือกวิธีชำระเงิน
                      </label>
                      <select
                        id="checkout-payment-method"
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value)}
                        required
                      >
                        <option value="COD">เก็บเงินปลายทาง (COD)</option>
                        <option value="QR">โอนผ่าน QR PromptPay</option>
                      </select>
                      <div className="summary-total-row">
                        <span>ยอดรวมสุทธิ</span>
                        <strong>฿{totalPrice.toLocaleString()}</strong>
                      </div>
                      <button type="submit" className="btn-primary full" disabled={submitting}>
                        {submitting ? 'กำลังดำเนินการ...' : 'ยืนยันคำสั่งซื้อ'}
                      </button>
                    </>
                  )}
                </form>
              </>
            )}
          </aside>
        </div>
      )}

      {/* Modal ตารางไซส์ */}
      {isSizeChartOpen && (
        <div
          className="modal-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setIsSizeChartOpen(false);
          }}
        >
          <div className="modal-box narrow-modal" onMouseDown={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>SIZE GUIDE</h3>
              <button type="button" className="icon-action-btn" onClick={() => setIsSizeChartOpen(false)}>
                <IconClose />
              </button>
            </div>

            <h4 className="sub-heading">เสื้อ (TOPS / OVERSIZED)</h4>
            <table className="data-table center-table">
              <thead>
                <tr>
                  <th>SIZE</th>
                  <th>รอบอก (นิ้ว)</th>
                  <th>ความยาว (นิ้ว)</th>
                  <th>ไหล่ (นิ้ว)</th>
                </tr>
              </thead>
              <tbody>
                <tr><td className="fw-medium">S</td><td>42"</td><td>27"</td><td>20"</td></tr>
                <tr><td className="fw-medium">M</td><td>44"</td><td>28"</td><td>21"</td></tr>
                <tr><td className="fw-medium">L</td><td>46"</td><td>29"</td><td>22"</td></tr>
                <tr><td className="fw-medium">XL</td><td>48"</td><td>30"</td><td>23"</td></tr>
                <tr><td className="fw-medium">2XL</td><td>50"</td><td>31"</td><td>24"</td></tr>
              </tbody>
            </table>

            <h4 className="sub-heading">กางเกง (BOTTOMS / PANTS)</h4>
            <table className="data-table center-table">
              <thead>
                <tr>
                  <th>SIZE</th>
                  <th>รอบเอว (นิ้ว)</th>
                  <th>สะโพก (นิ้ว)</th>
                  <th>ความยาว (นิ้ว)</th>
                </tr>
              </thead>
              <tbody>
                <tr><td className="fw-medium">28 / S</td><td>28–29"</td><td>38"</td><td>39"</td></tr>
                <tr><td className="fw-medium">30 / M</td><td>30–31"</td><td>40"</td><td>40"</td></tr>
                <tr><td className="fw-medium">32 / L</td><td>32–33"</td><td>42"</td><td>41"</td></tr>
                <tr><td className="fw-medium">34 / XL</td><td>34–35"</td><td>44"</td><td>41.5"</td></tr>
                <tr><td className="fw-medium">36 / 2XL</td><td>36–37"</td><td>46"</td><td>42"</td></tr>
              </tbody>
            </table>

            <h4 className="sub-heading">รองเท้า</h4>
            <div className="info-box">
              เลือกไซส์ EU 36–45 และตรวจสอบไซส์ตามป้ายที่ระบุในรายละเอียดสินค้า
            </div>

            <p className="muted-meta" style={{ marginTop: '14px' }}>
              * ขนาดอาจคลาดเคลื่อน ±0.5–1 นิ้ว จากการตัดเย็บและฟอกผ้า
            </p>
          </div>
        </div>
      )}

      {/* Modal API Endpoints (Admin) */}
      {isApiOpen && view === 'admin' && adminToken && (
        <div
          className="modal-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setIsApiOpen(false);
          }}
        >
          <div className="modal-box medium-modal" onMouseDown={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{'</> API ENDPOINTS'}</h3>
              <button type="button" className="icon-action-btn" onClick={() => setIsApiOpen(false)}>
                <IconClose />
              </button>
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>METHOD</th>
                  <th>ENDPOINT</th>
                  <th>คำอธิบาย</th>
                </tr>
              </thead>
              <tbody>
                <tr><td className="fw-medium">GET</td><td><code>/api/products</code></td><td>ดึงสินค้าทั้งหมด</td></tr>
                <tr><td className="fw-medium">GET</td><td><code>/api/categories</code></td><td>ดึงหมวดหมู่สินค้า</td></tr>
                <tr><td className="fw-medium">POST</td><td><code>/api/categories</code></td><td>เพิ่มหมวดหมู่ (Admin)</td></tr>
                <tr><td className="fw-medium">POST</td><td><code>/api/orders</code></td><td>สร้างออเดอร์ + ตัดสต็อกรวม + บันทึก size</td></tr>
                <tr><td className="fw-medium">POST</td><td><code>/api/orders/track</code></td><td>เช็กสถานะออเดอร์ (Order ID + เบอร์โทร)</td></tr>
                <tr><td className="fw-medium">POST</td><td><code>/api/orders/:id/confirm-payment</code></td><td>ลูกค้ายืนยันชำระ QR โดยไม่ส่งสลิป</td></tr>
                <tr><td className="fw-medium">GET</td><td><code>/api/orders</code></td><td>ดึงออเดอร์ทั้งหมด (Admin)</td></tr>
                <tr><td className="fw-medium">PUT</td><td><code>/api/orders/:id</code></td><td>ยืนยัน/จัดส่ง/ระบุพัสดุสูญหาย/ยกเลิก</td></tr>
                <tr><td className="fw-medium">GET/POST</td><td><code>/api/admin/inventory/losses</code></td><td>ประวัติและบันทึกของหาย/เสียหาย (Admin)</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="app-notification-root">
        {isNotificationCenterOpen && (
          <section className="notification-center" aria-label="ศูนย์แจ้งเตือน">
            <div className="notification-center-header">
              <div className="notification-center-title">
                <strong>ศูนย์แจ้งเตือน</strong>
                {unreadNotificationCount > 0 && (
                  <span className="notification-new-label">{unreadNotificationCount} ใหม่</span>
                )}
              </div>
              <div>
                {appNotifications.length > 0 && (
                  <button
                    type="button"
                    className="notification-clear-btn"
                    onClick={() => {
                      appNotificationIdsRef.current.clear();
                      setAppNotifications([]);
                    }}
                  >
                    ล้างทั้งหมด
                  </button>
                )}
                <button
                  type="button"
                  className="notification-close-btn"
                  aria-label="ปิดศูนย์แจ้งเตือน"
                  onClick={() => {
                    notificationCenterOpenRef.current = false;
                    setIsNotificationCenterOpen(false);
                  }}
                >
                  <IconClose />
                </button>
              </div>
            </div>
            {appNotifications.length === 0 ? (
              <div className="notification-empty">ยังไม่มีการแจ้งเตือน</div>
            ) : (
              <ul className="notification-list">
                {appNotifications.map((notification) => (
                  <li
                    className={`notification-item ${notification.read ? '' : 'unread'} ${notification.type === 'error' ? 'error' : ''}`}
                    key={notification.id}
                  >
                    <strong>{notification.title}</strong>
                    <p>{notification.body}</p>
                    <time dateTime={notification.createdAt}>
                      {new Date(notification.createdAt).toLocaleString('th-TH')}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        <button
          type="button"
          className={`notification-bell ${isNotificationCenterOpen ? 'active' : ''}`}
          aria-label={`เปิดการแจ้งเตือน (${unreadNotificationCount} รายการใหม่)`}
          aria-expanded={isNotificationCenterOpen}
          onClick={toggleNotificationCenter}
        >
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
            <path d="M10 21h4" />
          </svg>
          <span>แจ้งเตือน</span>
          {unreadNotificationCount > 0 && (
            <span className="notification-count">{unreadNotificationCount}</span>
          )}
        </button>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`toast-msg ${toast.type === 'error' ? 'error' : ''}`}
          role="status"
          aria-live="polite"
        >
          <span className="toast-icon" aria-hidden="true">
            {toast.type === 'error' ? '!' : '✓'}
          </span>
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default App;
