import { useEffect, useState } from 'react';
import api from './services/api';
import './App.css';

function App() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // ฟอร์มสั่งซื้อ
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('COD');

  const fetchData = async () => {
    try {
      const [prodRes, catRes] = await Promise.all([
        api.get('/products'),
        api.get('/categories'),
      ]);
      setProducts(prodRes.data);
      setCategories(catRes.data);
    } catch (err) {
      console.error('โหลดข้อมูลไม่สำเร็จ:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // เพิ่มสินค้าลงตะกร้า (ถ้ารุ่นเดียวกันจะบวกจำนวนแทนการเพิ่มแถวซ้ำ)
  const addToCart = (product) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        if (existing.quantity >= product.stock_quantity) return prev;
        return prev.map((item) =>
          item.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [...prev, { ...product, quantity: 1 }];
    });
  };

  const updateQuantity = (id, delta) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id !== id) return item;
          const nextQty = item.quantity + delta;
          if (nextQty > item.stock_quantity) return item;
          return { ...item, quantity: nextQty };
        })
        .filter((item) => item.quantity > 0)
    );
  };

  const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
  const totalPrice = cart.reduce((sum, item) => sum + Number(item.price) * item.quantity, 0);

  const handleCheckout = async (e) => {
    e.preventDefault();
    if (cart.length === 0) return;

    setSubmitting(true);
    try {
      const payload = {
        customer_name: customerName,
        customer_phone: customerPhone,
        customer_address: customerAddress,
        payment_method: paymentMethod,
        items: cart.map((item) => ({
          product_id: item.id,
          quantity: item.quantity,
        })),
      };

      const res = await api.post('/orders', payload);
      alert(`สั่งซื้อสำเร็จ! เลขที่คำสั่งซื้อ: #${res.data.order.id}`);

      // ล้างตะกร้าและฟอร์ม + โหลดสต็อกสินค้าใหม่จาก Database
      setCart([]);
      setCustomerName('');
      setCustomerPhone('');
      setCustomerAddress('');
      setIsCartOpen(false);
      fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'เกิดข้อผิดพลาดในการสั่งซื้อ');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredProducts = products.filter((p) => {
    const matchCategory =
      selectedCategory === 'all' || String(p.category_id) === String(selectedCategory);
    const matchSearch = p.name.toLowerCase().includes(search.toLowerCase());
    return matchCategory && matchSearch;
  });

  return (
    <div>
      <header className="navbar">
        <div className="navbar-inner">
          <div className="brand">
            BLACK <span>STREETWEAR</span>
          </div>

          <div className="search-box">
            <input
              type="text"
              placeholder="ค้นหาเสื้อผ้า สตรีทแวร์..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button type="button">ค้นหา</button>
          </div>

          <button
            className="cart-btn"
            type="button"
            onClick={() => setIsCartOpen(true)}
          >
            ตะกร้า ({totalItems})
          </button>
        </div>
      </header>

      <main className="container">
        <div className="category-bar">
          <button
            className={`category-chip ${selectedCategory === 'all' ? 'active' : ''}`}
            onClick={() => setSelectedCategory('all')}
          >
            ทั้งหมด
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              className={`category-chip ${selectedCategory === cat.id ? 'active' : ''}`}
              onClick={() => setSelectedCategory(cat.id)}
            >
              {cat.name}
            </button>
          ))}
        </div>

        <h2 className="section-title">สินค้าแนะนำ</h2>

        {loading ? (
          <div className="empty-state">กำลังโหลดสินค้า...</div>
        ) : filteredProducts.length === 0 ? (
          <div className="empty-state">ยังไม่มีสินค้าในระบบ</div>
        ) : (
          <div className="product-grid">
            {filteredProducts.map((product) => (
              <div className="product-card" key={product.id}>
                {product.image_url ? (
                  <img
                    src={product.image_url}
                    alt={product.name}
                    className="product-img"
                  />
                ) : (
                  <div className="product-img">ไม่มีรูปภาพ</div>
                )}
                <div className="product-info">
                  <div className="product-name">{product.name}</div>
                  <div className="product-price">฿{Number(product.price).toLocaleString()}</div>
                  <div className="product-meta">
                    <span>คงเหลือ {product.stock_quantity} ชิ้น</span>
                  </div>
                  <button
                    className="add-cart-btn"
                    onClick={() => addToCart(product)}
                    disabled={product.stock_quantity <= 0}
                  >
                    {product.stock_quantity > 0 ? 'เพิ่มลงตะกร้า' : 'สินค้าหมด'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* แผงตะกร้าสินค้า (Cart Drawer) */}
      {isCartOpen && (
        <div className="drawer-overlay" onClick={() => setIsCartOpen(false)}>
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <h3>ตะกร้าสินค้า ({totalItems})</h3>
              <button className="close-btn" onClick={() => setIsCartOpen(false)}>
                ปิด
              </button>
            </div>

            {cart.length === 0 ? (
              <div className="empty-state">ยังไม่มีสินค้าในตะกร้า</div>
            ) : (
              <>
                <div className="cart-list">
                  {cart.map((item) => (
                    <div className="cart-item" key={item.id}>
                      {item.image_url && <img src={item.image_url} alt={item.name} />}
                      <div className="cart-item-info">
                        <div className="cart-item-name">{item.name}</div>
                        <div className="cart-item-price">
                          ฿{(Number(item.price) * item.quantity).toLocaleString()}
                        </div>
                      </div>
                      <div className="qty-controls">
                        <button type="button" onClick={() => updateQuantity(item.id, -1)}>
                          -
                        </button>
                        <span>{item.quantity}</span>
                        <button type="button" onClick={() => updateQuantity(item.id, 1)}>
                          +
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <form className="checkout-form" onSubmit={handleCheckout}>
                  <h4>ข้อมูลจัดส่ง</h4>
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
                    rows="3"
                    placeholder="ที่อยู่จัดส่ง"
                    value={customerAddress}
                    onChange={(e) => setCustomerAddress(e.target.value)}
                    required
                  />
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                  >
                    <option value="COD">เก็บเงินปลายทาง (COD)</option>
                    <option value="QR">โอนผ่าน QR PromptPay</option>
                  </select>

                  <div className="total-row">
                    <span>ยอดรวมทั้งหมด</span>
                    <span>฿{totalPrice.toLocaleString()}</span>
                  </div>

                  <button
                    type="submit"
                    className="submit-order-btn"
                    disabled={submitting}
                  >
                    {submitting ? 'กำลังสั่งซื้อ...' : 'ยืนยันคำสั่งซื้อ'}
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
