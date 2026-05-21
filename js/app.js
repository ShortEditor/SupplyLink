/* SupplyLink Core Application Engine — Firebase Auth + Firestore */
'use strict';

const SL_KEY = 'supplylink_v3';

const DEFAULT_STORE = {
  name: '', owner: '', phone: '', address: '', gst: '',
  creditLimit: 0, creditUsed: 0,
  memberSince: new Date().getFullYear().toString()
};

// ─── Hard-coded Admin UID (set after first admin sign-up via Firebase Console)
// Leave blank to use email match instead
const ADMIN_EMAIL = 'shorteditor88@gmail.com'; // ← Change this to YOUR admin email

class SupplyLinkApp {
  constructor() {
    this._listeners = [];
    this.db = null;
    this.auth = null;
    this.firebaseReady = false;
    this.currentUser = null;          // Firebase Auth user object
    
    // Theme Support
    this.initTheme();

    // PWA Support
    this.deferredPrompt = null;
    this.initPwa();

    this._loadLocal();

    if (window.USE_FIREBASE) {
      this._initFirebase();
    }
  }

  /* ─── LOCAL STATE ─── */
  _loadLocal() {
    try {
      const raw = localStorage.getItem(SL_KEY);
      this.local = raw ? JSON.parse(raw) : null;
    } catch { this.local = null; }

    if (!this.local) {
      this.local = { store: { ...DEFAULT_STORE }, cart: [], user: null };
      this._saveLocal();
    }
  }

  _saveLocal() {
    localStorage.setItem(SL_KEY, JSON.stringify(this.local));
  }

  /* ─── PWA (Progressive Web App) Support ─── */
  initPwa() {
    // 1. Register Service Worker
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js')
          .then(reg => console.log('[SupplyLink] Service Worker registered:', reg.scope))
          .catch(err => console.error('[SupplyLink] Service Worker registration failed:', err));
      });
    }

    // 2. Listen for Install Prompt
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredPrompt = e;
      // Update UI to notify user they can install the PWA
      const installBtn = document.getElementById('installPwaBtn');
      if (installBtn) installBtn.style.display = 'inline-flex';
    });

    window.addEventListener('appinstalled', () => {
      this.deferredPrompt = null;
      console.log('[SupplyLink] PWA was installed');
      const installBtn = document.getElementById('installPwaBtn');
      if (installBtn) installBtn.style.display = 'none';
    });
  }

  async installPwa() {
    if (!this.deferredPrompt) {
      this.toast('App is already installed or not supported on this browser.', 'info');
      return;
    }
    this.deferredPrompt.prompt();
    const { outcome } = await this.deferredPrompt.userChoice;
    console.log(`User response to the install prompt: ${outcome}`);
    this.deferredPrompt = null;
    const installBtn = document.getElementById('installPwaBtn');
    if (installBtn) installBtn.style.display = 'none';
  }

  /* ─── FIREBASE INIT ─── */
  _initFirebase() {
    try {
      if (!firebase.apps.length) {
        firebase.initializeApp(window.FIREBASE_CONFIG);
      }
      this.db = firebase.firestore();
      this.auth = firebase.auth();
      this.firebaseReady = true;
      console.log('[SupplyLink] Firebase connected ✓');

      // ── AUTO SESSION RESTORE ──
      // Firebase Auth persists the session across browser restarts by default.
      // If our localStorage session was ever lost, this restores it automatically.
      this.auth.onAuthStateChanged(async (firebaseUser) => {
        const currentPage = window.location.pathname.split('/').pop() || 'index.html';
        const isLoginPage = currentPage === 'index.html' || currentPage === 'admin-login.html' || currentPage === '';

        if (firebaseUser && !this.local.user && !isLoginPage) {
          // Session was lost from localStorage but Firebase still has it — restore silently
          const role = firebaseUser.email === ADMIN_EMAIL ? 'admin' : 'store';
          this.local.user = { type: role, uid: firebaseUser.uid, email: firebaseUser.email };
          this.currentUser = firebaseUser;
          if (role === 'store') await this._loadStoreProfile(firebaseUser.uid);
          this._saveLocal();
        } else if (!firebaseUser && this.local.user && !isLoginPage) {
          // Firebase session expired — clear our session and redirect to login
          this.local.user = null;
          this.local.store = { ...DEFAULT_STORE };
          this._saveLocal();
          window.location.href = 'index.html';
        }
      });
    } catch (err) {
      console.error('[SupplyLink] Firebase init failed:', err.message);
    }
  }

  /* ─── PHONE + PIN AUTH (for kirana store owners) ─── */

  /** Login with mobile number + 4-digit PIN
   *  Firebase requires min 6-char passwords, so we pad the PIN internally.
   */
  async loginWithPhone(mobile, pin) {
    const email = mobile.replace(/\D/g, '') + '@supplylink.in';
    return this.loginWithEmail(email, this._padPin(pin));
  }

  /** Register store with mobile + PIN */
  async registerStoreWithPhone(mobile, pin, storeData) {
    const email = mobile.replace(/\D/g, '') + '@supplylink.in';
    return this.registerStore(email, this._padPin(pin), { ...storeData, phone: mobile.replace(/\D/g, '') });
  }

  /** Firebase requires min 6 chars — pad 4-digit PIN to 6 securely */
  _padPin(pin) { return String(pin) + 'SL'; }

  /* ─── EMAIL AUTH (used by admin-login.html) ─── */

  async loginWithEmail(email, password) {
    if (!this.firebaseReady) throw new Error('Firebase not connected. Check your firebase-config.js.');
    const cred = await this.auth.signInWithEmailAndPassword(email, password);
    const user = cred.user;
    const role = user.email === ADMIN_EMAIL ? 'admin' : 'store';
    this.currentUser = user;
    this.local.user = { type: role, uid: user.uid, email: user.email };
    if (role === 'store') await this._loadStoreProfile(user.uid);
    this._saveLocal();
    return { role, uid: user.uid };
  }

  async registerStore(email, password, storeData) {
    if (!this.firebaseReady) throw new Error('Firebase not connected.');
    const cred = await this.auth.createUserWithEmailAndPassword(email, password);
    const user = cred.user;
    this.currentUser = user;
    const profile = { ...DEFAULT_STORE, ...storeData, email, uid: user.uid, createdAt: firebase.firestore.Timestamp.now() };
    await this.db.collection('stores').doc(user.uid).set(profile);
    Object.assign(this.local.store, profile);
    this.local.user = { type: 'store', uid: user.uid, email };
    this._saveLocal();
    return { uid: user.uid };
  }

  /** Load store profile from Firestore into localStorage cache */
  async _loadStoreProfile(uid) {
    try {
      const doc = await this.db.collection('stores').doc(uid).get();
      if (doc.exists) {
        Object.assign(this.local.store, doc.data());
      }
    } catch (e) {
      console.warn('Could not load store profile:', e.message);
    }
  }

  logout() {
    if (this.auth) this.auth.signOut().catch(() => { });
    const wasAdmin = this.local.user?.type === 'admin';
    this.local.user = null;
    this.local.store = { ...DEFAULT_STORE };
    this.currentUser = null;
    this._saveLocal();
    window.location.href = wasAdmin ? 'admin-login.html' : 'index.html';
  }

  /**
   * Guard pages. Redirects if not logged in or wrong role.
   * Returns true if allowed, false if redirected.
   */
  checkAuth(required) {
    const u = this.local.user;
    if (!u) { window.location.href = 'index.html'; return false; }
    if (required && u.type !== required) {
      window.location.href = u.type === 'admin' ? 'admin.html' : 'dashboard.html';
      return false;
    }
    return true;
  }

  get isFirebase() { return this.firebaseReady && !!this.db; }
  get userUid() { return this.local.user?.uid || null; }
  get isAdmin() { return this.local.user?.type === 'admin'; }

  /* ─── PRODUCTS ─── */
  getProducts(callback) {
    if (this.isFirebase) {
      const unsub = this.db.collection('products').orderBy('name')
        .onSnapshot(snap => {
          callback(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        }, err => { console.error('Products:', err); callback([]); });
      this._listeners.push(unsub);
    } else {
      callback([]);
    }
  }

  async addProduct(data) {
    if (!this.isFirebase) { this.toast('Firebase required', 'error'); return; }
    if (!this.isAdmin) { this.toast('Admin access required', 'error'); return; }
    return this.db.collection('products').add({
      ...data, createdAt: firebase.firestore.Timestamp.now()
    });
  }

  async updateProduct(id, data) {
    if (!this.isFirebase || !this.isAdmin) return;
    return this.db.collection('products').doc(id).update(data);
  }

  async deleteProduct(id) {
    if (!this.isFirebase || !this.isAdmin) return;
    return this.db.collection('products').doc(id).delete();
  }

  /* ─── COUPONS ─── */
  getCoupons(callback) {
    if (this.isFirebase) {
      const unsub = this.db.collection('coupons').orderBy('code')
        .onSnapshot(snap => {
          callback(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        }, err => { console.error('Coupons:', err); callback([]); });
      this._listeners.push(unsub);
    } else {
      callback([]);
    }
  }

  async addCoupon(data) {
    if (!this.isFirebase || !this.isAdmin) return;
    return this.db.collection('coupons').add({
      ...data, createdAt: firebase.firestore.Timestamp.now()
    });
  }

  async updateCoupon(id, data) {
    if (!this.isFirebase || !this.isAdmin) return;
    return this.db.collection('coupons').doc(id).update(data);
  }

  async deleteCoupon(id) {
    if (!this.isFirebase || !this.isAdmin) return;
    return this.db.collection('coupons').doc(id).delete();
  }

  async validateCoupon(code, cartTotal) {
    if (!this.isFirebase) throw new Error('Firebase required');
    const snap = await this.db.collection('coupons').where('code', '==', code.toUpperCase()).limit(1).get();
    if (snap.empty) throw new Error('Invalid coupon code');
    
    const coupon = snap.docs[0].data();
    if (!coupon.active) throw new Error('This coupon is currently inactive');
    if (cartTotal < (coupon.minOrderValue || 0)) {
      throw new Error(`Minimum order value of ₹${coupon.minOrderValue} required`);
    }
    
    return { id: snap.docs[0].id, ...coupon };
  }

  /* ─── INTELLIGENCE ENGINE (v2.0) ─── */
  
  // Calculate recommended products based on past orders
  async getSmartRecommendations(storeId) {
    if (!this.isFirebase) return [];
    try {
      // Get last 10 orders for this store
      const snap = await this.db.collection('orders')
        .where('storeId', '==', storeId)
        .orderBy('createdAt', 'desc')
        .limit(10).get();
      
      if (snap.empty) return [];

      const itemCounts = {};
      snap.docs.forEach(doc => {
        const items = doc.data().items || [];
        items.forEach(item => {
          if (!itemCounts[item.name]) itemCounts[item.name] = { qty: 0, count: 0 };
          itemCounts[item.name].qty += item.qty;
          itemCounts[item.name].count += 1;
        });
      });

      // Sort by frequency of purchase, then by quantity
      const sorted = Object.keys(itemCounts).sort((a, b) => {
        if (itemCounts[b].count === itemCounts[a].count) {
          return itemCounts[b].qty - itemCounts[a].qty;
        }
        return itemCounts[b].count - itemCounts[a].count;
      });

      return sorted.slice(0, 3).map(name => {
        const avgQty = Math.round(itemCounts[name].qty / snap.docs.length);
        return { name, suggestedQty: avgQty > 0 ? avgQty : 1 };
      });
    } catch(e) {
      console.error('Smart AI Error:', e);
      return [];
    }
  }

  // Calculate Credit Risk
  calculateStoreRisk(storeData) {
    if (!storeData) return { score: 0, level: 'Low', color: 'green' };
    const limit = storeData.creditLimit || 0;
    const used = storeData.creditUsed || 0;
    if (limit === 0) return { score: 0, level: 'N/A', color: 'gray' };

    const utilization = used / limit;
    let score = utilization * 100;
    let level = 'Low';
    let color = 'green';

    if (score >= 85) { level = 'High'; color = 'red'; }
    else if (score >= 60) { level = 'Medium'; color = 'orange'; }

    return { score: Math.round(score), level, color };
  }

  // ─── THEME TOGGLE ──────────────────────────────────────────────────────────
  initTheme() {
    // Read from localStorage or default to dark
    const savedTheme = localStorage.getItem('supplylink_theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);
  }

  toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme');
    const newTheme = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('supplylink_theme', newTheme);
    
    // Update any UI toggles if present
    const toggles = document.querySelectorAll('.theme-toggle-btn i');
    toggles.forEach(icon => {
      icon.className = newTheme === 'dark' ? 'fas fa-sun' : 'fas fa-moon';
    });
    
    this.toast(`Switched to ${newTheme} mode`, 'success');
  }

  /* ─── ORDERS ─── */
  getOrders(callback) {
    if (!this.isFirebase) { callback([]); return; }

    // Single-field orderBy only — no composite index needed
    // For store owners, filter client-side by storeId
    const unsub = this.db.collection('orders')
      .orderBy('createdAt', 'desc')
      .onSnapshot(snap => {
        let orders = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        // Filter store owner's own orders client-side
        if (!this.isAdmin && this.userUid) {
          orders = orders.filter(o => o.storeId === this.userUid);
        }
        callback(orders);
      }, err => { console.error('Orders:', err); callback([]); });
    this._listeners.push(unsub);
  }

  async placeOrder(cartItems, paymentMethod, total, couponCode = null, discountAmount = 0) {
    if (!this.isFirebase) {
      this.toast('Firebase required to place orders', 'error'); return null;
    }
    if (paymentMethod === 'credit') {
      const avail = (this.local.store.creditLimit || 0) - (this.local.store.creditUsed || 0);
      if (total > avail) { this.toast('Credit limit exceeded', 'error'); return null; }
    }

    const order = {
      date: new Date().toISOString().split('T')[0],
      total, status: 'processing', paymentMethod,
      couponCode, discountAmount,
      items: cartItems.map(i => ({ name: i.name, qty: i.quantity, price: i.price, mrp: i.mrp || i.price })),
      storeId: this.userUid || 'unknown',
      storeName: this.local.store.name || 'Unknown Store',
      storeAddress: this.local.store.address || '',
      storePhone: this.local.store.phone || '',
      storeEmail: this.local.user?.email || '',
      createdAt: firebase.firestore.Timestamp.now()
    };

    if (paymentMethod === 'credit') {
      this.local.store.creditUsed = (this.local.store.creditUsed || 0) + total;
      this._saveLocal();
      this.db.collection('stores').doc(this.userUid).update({ creditUsed: this.local.store.creditUsed }).catch(() => { });
    }

    const ref = await this.db.collection('orders').add(order);
    this.clearCart();
    return { id: ref.id, ...order };
  }

  async updateOrderStatus(id, status) {
    if (!this.isFirebase || !this.isAdmin) return;
    return this.db.collection('orders').doc(id).update({
      status, updatedAt: firebase.firestore.Timestamp.now()
    });
  }


  /** Called by delivery.html - no admin role needed */
  async deliverOrder(id) {
    if (!this.isFirebase) throw new Error('Firebase not connected');
    return this.db.collection('orders').doc(id).update({
      status:        'delivered',
      paymentStatus: 'paid',
      deliveredAt:   firebase.firestore.Timestamp.now(),
      updatedAt:     firebase.firestore.Timestamp.now()
    });
  }

  /** Real-time feed of shipped orders for delivery guy */
  getShippedOrders(callback) {
    if (!this.isFirebase) { callback([]); return; }
    const unsub = this.db.collection('orders')
      .where('status', '==', 'shipped')
      .onSnapshot(
        snap => { callback(snap.docs.map(d => ({ id: d.id, ...d.data() }))); },
        err  => { console.error('Delivery orders:', err); callback([]); }
      );
    this._listeners.push(unsub);
  }

  async deleteStore(storeId) {
    if (!this.isFirebase || !this.isAdmin) return;
    return this.db.collection('stores').doc(storeId).delete();
  }

  /* ─── CART ─── */
  get cart() { return this.local.cart; }

  addToCart(product, quantity) {
    const qty = parseInt(quantity);
    const existing = this.local.cart.find(c => c.productId === product.id);
    if (existing) { existing.quantity += qty; }
    else {
      this.local.cart.push({
        productId: product.id, name: product.name, brand: product.brand || '',
        price: product.price, mrp: product.mrp, image: product.image || '',
        unit: product.unit, quantity: qty
      });
    }
    this._saveLocal();
    this.refreshCartBadge();
    this.toast(`${product.name} added to cart`, 'success');
  }

  updateCartQty(productId, qty) {
    if (qty <= 0) this.local.cart = this.local.cart.filter(c => c.productId !== productId);
    else {
      const item = this.local.cart.find(c => c.productId === productId);
      if (item) item.quantity = qty;
    }
    this._saveLocal();
    this.refreshCartBadge();
  }

  clearCart() { this.local.cart = []; this._saveLocal(); this.refreshCartBadge(); }

  getCartTotal() { return this.local.cart.reduce((s, i) => s + i.price * i.quantity, 0); }

  refreshCartBadge() {
    document.querySelectorAll('.cart-count').forEach(el => {
      const n = this.local.cart.length;
      el.textContent = n;
      el.style.display = n > 0 ? 'flex' : 'none';
    });
  }

  /* ─── STORE PROFILE ─── */
  get store() { return this.local.store; }

  updateStore(data) {
    Object.assign(this.local.store, data);
    this._saveLocal();
    if (this.isFirebase && this.userUid) {
      this.db.collection('stores').doc(this.userUid).set(data, { merge: true })
        .catch(e => console.warn('Store sync failed:', e));
    }
  }

  /* ─── UTILS ─── */
  format(amount) {
    if (amount == null || isNaN(amount)) return '₹0';
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount);
  }

  toast(message, type = 'success') {
    let c = document.getElementById('toast-container');
    if (!c) { c = document.createElement('div'); c.id = 'toast-container'; document.body.appendChild(c); }
    const icons = { success: 'fa-check-circle', error: 'fa-times-circle', info: 'fa-info-circle', warning: 'fa-exclamation-triangle' };
    const t = document.createElement('div');
    t.className = `toast toast-${type}`;
    t.innerHTML = `<i class="fas ${icons[type] || icons.info}"></i> ${message}`;
    c.appendChild(t);
    setTimeout(() => { t.style.cssText += 'opacity:0;transform:translateX(16px);transition:all .3s'; setTimeout(() => t.remove(), 300); }, 3500);
  }

  /* ─── LAYOUT ─── */
  renderSidebar(activePage) {
    const pages = [
      { id: 'dashboard', icon: 'fa-grid-2', label: 'Dashboard', href: 'dashboard.html' },
      { id: 'catalog', icon: 'fa-shop', label: 'Product Catalog', href: 'catalog.html' },
      { id: 'cart', icon: 'fa-cart-shopping', label: 'My Cart', href: 'cart.html', badge: true },
      { id: 'orders', icon: 'fa-truck-fast', label: 'Orders', href: 'orders.html' },
      { id: 'payments', icon: 'fa-wallet', label: 'Payments & Credit', href: 'payments.html' },
      { id: 'profile', icon: 'fa-store', label: 'Store Profile', href: 'profile.html' },
    ];
    const n = this.local.cart.length;
    return `
      <div class="sidebar-logo">
        <div class="logo-icon"><i class="fas fa-boxes-stacked"></i></div>
        <div class="logo-text">Supply<span>Link</span></div>
      </div>
      <nav class="sidebar-nav">
        <div class="nav-section">Main Menu</div>
        ${pages.map(p => `
          <a href="${p.href}" class="nav-link ${activePage === p.id ? 'active' : ''}">
            <i class="fas ${p.icon}"></i>${p.label}
            ${p.badge && n > 0 ? `<span class="nav-badge">${n}</span>` : ''}
          </a>`).join('')}
      </nav>
      <div class="sidebar-footer">
        <div style="padding:.5rem .75rem 1rem;font-size:12px;color:var(--sidebar-text);border-top:1px solid rgba(255,255,255,.06);padding-top:.85rem;margin-bottom:.75rem">
          <div style="font-weight:700;color:var(--sidebar-text-hover)">${this.local.store.name || 'My Store'}</div>
          <div>${this.local.store.owner || this.local.user?.email || 'Owner'}</div>
        </div>
        <button onclick="app.logout()" class="btn btn-outline btn-full text-sm" style="color:#fca5a5;border-color:rgba(239,68,68,.3)">
          <i class="fas fa-sign-out-alt"></i> Sign Out
        </button>
      </div>`;
  }

  renderTopbar(title) {
    const s = this.local.store;
    const n = this.local.cart.length;
    const initial = s.name ? s.name[0].toUpperCase() : (s.owner ? s.owner[0].toUpperCase() : '?');
    const themeIcon = document.documentElement.getAttribute('data-theme') === 'light' ? 'fa-moon' : 'fa-sun';
    return `
      <div class="flex items-center gap-3">
        <button class="mobile-btn" id="menuToggle"><i class="fas fa-bars"></i></button>
        <div class="font-semibold text-md">${title}</div>
      </div>
      <div class="flex items-center gap-2">
        <button class="topbar-icon-btn theme-toggle-btn" onclick="app.toggleTheme()">
          <i class="fas ${themeIcon}"></i>
        </button>
        ${this.firebaseReady
        ? `<div class="badge badge-green"><i class="fas fa-circle" style="font-size:7px"></i> Live</div>`
        : `<div class="badge badge-orange"><i class="fas fa-database"></i> Offline</div>`}
        <a href="cart.html" class="topbar-icon-btn">
          <i class="fas fa-cart-shopping"></i>
          <span class="cart-count" style="display:${n > 0 ? 'flex' : 'none'}">${n}</span>
        </a>
        <a href="profile.html" class="topbar-user ml-2">
          <div class="avatar avatar-md">${initial}</div>
          <div class="topbar-user-info hide-sm">
            <div class="topbar-user-name">${s.owner || this.local.user?.email || 'Owner'}</div>
            <div class="topbar-user-role">${s.name || 'Store Owner'}</div>
          </div>
        </a>
      </div>`;
  }

  initLayout(page, title) {
    const sidebar = document.getElementById('sidebar');
    const topbar = document.getElementById('topbar');
    const overlay = document.getElementById('sidebarOverlay');
    if (sidebar) sidebar.innerHTML = this.renderSidebar(page);
    if (topbar) topbar.innerHTML = this.renderTopbar(title);
    this.refreshCartBadge();
    if (!this.firebaseReady) this._showOfflineBanner();
    document.addEventListener('click', e => {
      const btn = e.target.closest('#menuToggle');
      if (btn && sidebar) { sidebar.classList.toggle('open'); overlay?.classList.toggle('open'); }
      if (overlay && e.target === overlay) { sidebar.classList.remove('open'); overlay.classList.remove('open'); }
    });
  }

  _showOfflineBanner() {
    if (document.getElementById('setup-banner')) return;
    const b = document.createElement('div');
    b.id = 'setup-banner';
    b.style.cssText = 'position:fixed;bottom:0;left:0;right:0;background:#1e40af;color:#fff;padding:.75rem 1.5rem;font-size:13px;z-index:9998;display:flex;align-items:center;justify-content:space-between;gap:1rem;box-shadow:0 -2px 12px rgba(0,0,0,.2)';
    b.innerHTML = `<div><i class="fas fa-database mr-2"></i><strong>Firebase not connected.</strong> Orders & products won't save.</div>
      <button onclick="this.parentElement.remove()" style="color:#93c5fd;background:none;border:none;cursor:pointer;font-size:18px">×</button>`;
    document.body.appendChild(b);
  }

  destroy() { this._listeners.forEach(u => u && u()); this._listeners = []; }
}

window.app = new SupplyLinkApp();
