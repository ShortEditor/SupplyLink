// admin.js — Admin Panel Logic

// ── Cloudinary Image Upload Configuration ──────────────────────────────────
// Sign up FREE at cloudinary.com → Dashboard → copy "Cloud Name"
// Then create an UNSIGNED upload preset: Settings → Upload → Add preset → Unsigned
const CLOUDINARY_CLOUD_NAME   = 'dlw5v5zot';                   // e.g. 'my-cloud-abc'
const CLOUDINARY_UPLOAD_PRESET = 'supplylink_products'; // your unsigned preset name
// ───────────────────────────────────────────────────────────────────────────

let allProducts = [];
let allOrders   = [];
let allCoupons  = [];
let allStores   = [];

document.addEventListener('DOMContentLoaded', () => {
  app.checkAuth('admin');
  document.getElementById('adminInitials').textContent = 'AD';

  // ── Mobile sidebar toggle ──
  const sidebar = document.getElementById('adminSidebar');
  const overlay = document.getElementById('adminOverlay');
  const toggle  = document.getElementById('adminMenuToggle');
  if (toggle && sidebar && overlay) {
    toggle.addEventListener('click', () => {
      sidebar.classList.toggle('open');
      overlay.classList.toggle('open');
    });
    overlay.addEventListener('click', () => {
      sidebar.classList.remove('open');
      overlay.classList.remove('open');
    });
  }

  // ── Tab switching ──
  document.querySelectorAll('.admin-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.admin-tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
      // Close sidebar on mobile after tab switch
      if (sidebar) { sidebar.classList.remove('open'); overlay && overlay.classList.remove('open'); }
    });
  });

  // ── Real-time products ──
  app.getProducts(products => {
    allProducts = products;
    document.getElementById('kpiProducts').textContent = products.length;
    renderProductsTable();
    renderOverviewCharts();
  });

  // ── Real-time orders ──
  app.getOrders(orders => {
    allOrders = orders;
    const active = orders.filter(o => ['processing','packed','shipped'].includes(o.status));
    document.getElementById('kpiOrders').textContent = active.length;
    document.getElementById('kpiRevenue').textContent =
      app.format(orders.reduce((s, o) => s + (o.total || 0), 0));
    renderOrdersTable();
    renderActivity(orders.slice(0, 5));
    renderAnalytics();
    renderOverviewCharts();
  });

  // ── Real-time stores ──
  if (app.isFirebase) {
    app.db.collection('stores').orderBy('createdAt', 'desc').onSnapshot(snap => {
      const stores = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      allStores = stores;
      const count = stores.length;
      const el1 = document.getElementById('kpiStores');
      const el2 = document.getElementById('storeCountDisplay');
      if (el1) el1.textContent = count;
      if (el2) el2.textContent = count;
      renderStoresTable(stores);
      renderAnalytics(); // Re-render risk list
    }, err => { console.error('Stores load failed:', err); });
  }

  // ── Real-time coupons ──
  app.getCoupons(coupons => {
    allCoupons = coupons;
    renderCouponsTable();
  });
});

/* ── PRODUCTS TABLE ─────────────────────────────────────────────────────── */
function renderProductsTable() {
  const tbody = document.getElementById('productsTable');
  if (!allProducts.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="text-center text-secondary py-6">No products yet. Click "Add Product" to add your first product.</td></tr>`;
    return;
  }
  tbody.innerHTML = allProducts.map(p => {
    const disc  = p.mrp > 0 ? Math.round((p.mrp - p.price) / p.mrp * 100) : 0;
    const isLow = p.stock < (p.moq || 1) * 2;
    return `
      <tr>
        <td>
          <div class="flex items-center gap-3">
            <img src="${p.image || ''}" class="product-thumb" alt="${p.name}"
              onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"
              style="display:${p.image ? 'block' : 'none'}">
            <div style="width:44px;height:44px;border-radius:var(--radius-sm);background:var(--gray-100);display:${p.image ? 'none' : 'flex'};align-items:center;justify-content:center;font-size:20px;flex-shrink:0">📦</div>
            <span class="font-semibold text-sm">${p.name}</span>
          </div>
        </td>
        <td class="text-sm">${p.brand || '—'}</td>
        <td><span class="badge badge-gray capitalize">${p.category || '—'}</span></td>
        <td class="font-bold text-primary text-sm">₹${p.price}</td>
        <td class="text-sm">₹${p.mrp} <span class="badge badge-red ml-1">${disc}%</span></td>
        <td><span class="${isLow ? 'text-red font-bold' : 'text-green font-bold'} text-sm">${p.stock}</span></td>
        <td>
          <div class="flex gap-1">
            <button onclick="editProduct('${p.id}')" class="btn btn-outline-primary btn-icon-sm" title="Edit"><i class="fas fa-edit"></i></button>
            <button onclick="deleteProduct('${p.id}')" class="btn btn-danger btn-icon-sm" title="Delete"><i class="fas fa-trash"></i></button>
          </div>
        </td>
      </tr>`;
  }).join('');
}

/* ── ORDERS TABLE ───────────────────────────────────────────────────────── */
function renderOrdersTable() {
  const tbody        = document.getElementById('ordersTable');
  const searchVal    = (document.getElementById('orderSearch')?.value || '').toLowerCase().trim();
  const statusFilter = document.getElementById('orderStatusFilter')?.value || 'active';

  const ACTIVE_STATUSES = ['processing', 'packed', 'shipped'];

  let filtered = allOrders.filter(o => {
    // Status filter
    if (statusFilter === 'active')   return ACTIVE_STATUSES.includes(o.status);
    if (statusFilter === 'all')      return true;
    return o.status === statusFilter;
  });

  // Search filter (order id or store name)
  if (searchVal) {
    filtered = filtered.filter(o =>
      (o.id || '').toLowerCase().includes(searchVal) ||
      (o.storeName || '').toLowerCase().includes(searchVal) ||
      (o.storeEmail || '').toLowerCase().includes(searchVal)
    );
  }

  if (!filtered.length) {
    const msg = statusFilter === 'active'
      ? '✅ No pending orders — all caught up!'
      : 'No orders match your filter.';
    tbody.innerHTML = `<tr><td colspan="7" class="text-center text-secondary py-8">${msg}</td></tr>`;
    return;
  }

  const payLabels = { credit: 'Store Credit', upi: 'UPI', cod: 'Cash on Delivery' };
  tbody.innerHTML = filtered.map(o => `
    <tr>
      <td><span class="font-bold text-primary" style="font-size:12px">${o.id}</span></td>
      <td class="text-sm">${o.storeName || o.storeEmail || 'Unknown Store'}</td>
      <td class="font-bold">${app.format(o.total)}</td>
      <td><span class="badge badge-gray">${payLabels[o.paymentMethod] || o.paymentMethod || '—'}</span></td>
      <td class="text-sm text-muted">${o.date || '—'}</td>
      <td><span class="status-badge status-${o.status}">${o.status.charAt(0).toUpperCase() + o.status.slice(1)}</span></td>
      <td>
        <select class="status-select" onchange="updateStatus('${o.id}', this.value)">
          <option value="processing" ${o.status==='processing'?'selected':''}>Processing</option>
          <option value="packed"     ${o.status==='packed'    ?'selected':''}>Packed</option>
          <option value="shipped"    ${o.status==='shipped'   ?'selected':''}>Shipped</option>
          <option value="delivered"  ${o.status==='delivered' ?'selected':''}>Mark Delivered ✅</option>
          <option value="cancelled"  ${o.status==='cancelled' ?'selected':''}>Cancel ❌</option>
        </select>
      </td>
    </tr>`).join('');
}

/* ── ACTIVITY ───────────────────────────────────────────────────────────── */
function renderActivity(orders) {
  const container = document.getElementById('recentActivity');
  if (!orders.length) { container.innerHTML = '<p class="text-sm text-secondary">No orders yet.</p>'; return; }
  container.innerHTML = orders.map(o => `
    <div style="display:flex;align-items:center;gap:.75rem;padding:.7rem 0;border-bottom:1px solid var(--gray-100)">
      <span class="status-badge status-${o.status}">${o.status}</span>
      <span class="text-sm font-semibold">${o.id}</span>
      <span class="text-xs text-muted">${o.storeName || ''}</span>
      <span class="text-sm text-secondary ml-auto">${app.format(o.total)}</span>
    </div>`).join('');
}

/* ── STORES TABLE ───────────────────────────────────────────────────────── */
function renderStoresTable(stores) {
  const tbody = document.getElementById('storesTable');
  if (!tbody) return;
  if (!stores.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="text-center text-secondary py-8">🏪 No stores registered yet.</td></tr>`;
    return;
  }
  tbody.innerHTML = stores.map(s => {
    const phone = s.phone || (s.email || '').replace('@supplylink.in', '') || '—';
    const displayPhone = phone.length === 10 ? `+91 ${phone.slice(0,5)} ${phone.slice(5)}` : phone;
    const regDate = s.createdAt?.toDate
      ? s.createdAt.toDate().toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' })
      : '—';
    const creditUsed  = s.creditUsed  || 0;
    const creditLimit = s.creditLimit || 0;
    const safeName = (s.name || 'Unnamed Store').replace(/'/g, "\\'");
    return `
      <tr>
        <td>
          <div class="font-semibold text-sm">${s.name || '—'}</div>
          <div class="text-xs text-muted">${s.address || ''}</div>
        </td>
        <td class="text-sm">${s.owner || '—'}</td>
        <td>
          <a href="tel:${phone}" style="color:var(--primary);font-weight:600;font-size:13px">
            <i class="fas fa-phone text-xs mr-1"></i>${displayPhone}
          </a>
        </td>
        <td class="text-sm text-secondary">${s.address || '—'}</td>
        <td>
          <div class="text-sm font-bold">${app.format(creditLimit)}</div>
          <div class="text-xs text-muted">Used: ${app.format(creditUsed)}</div>
        </td>
        <td class="text-xs text-muted">${regDate}</td>
        <td>
          <button onclick="deleteStore('${s.id}', '${safeName}')"
            class="btn btn-danger btn-icon-sm" title="Delete Store">
            <i class="fas fa-trash"></i>
          </button>
        </td>
      </tr>`;
  }).join('');
}

/* ── COUPONS TABLE ──────────────────────────────────────────────────────── */
function renderCouponsTable() {
  const tbody = document.getElementById('couponsTable');
  if (!tbody) return;
  if (!allCoupons.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-secondary py-8">🎟️ No coupons created yet.</td></tr>`;
    return;
  }
  tbody.innerHTML = allCoupons.map(c => {
    const discStr = c.type === 'percentage' ? `${c.value}% OFF` : `₹${c.value} OFF`;
    const minStr  = c.minOrderValue ? `₹${c.minOrderValue}` : 'None';
    return `
      <tr>
        <td>
          <div class="font-bold" style="letter-spacing:1px;color:var(--primary)">${c.code}</div>
        </td>
        <td class="font-semibold">${discStr}</td>
        <td class="text-sm">${minStr}</td>
        <td>
          <span class="badge ${c.active ? 'badge-green' : 'badge-gray'}">
            ${c.active ? 'Active' : 'Inactive'}
          </span>
        </td>
        <td>
          <div class="flex gap-1">
            <button onclick="editCoupon('${c.id}')" class="btn btn-outline-primary btn-icon-sm" title="Edit"><i class="fas fa-edit"></i></button>
            <button onclick="deleteCoupon('${c.id}', '${c.code}')" class="btn btn-danger btn-icon-sm" title="Delete"><i class="fas fa-trash"></i></button>
          </div>
        </td>
      </tr>`;
  }).join('');
}

/* ── DELETE COUPON ──────────────────────────────────────────────────────── */
async function deleteCoupon(id, code) {
  if (!confirm(`Delete coupon "${code}"?`)) return;
  try {
    await app.deleteCoupon(id);
    app.toast(`Coupon ${code} deleted`, 'success');
  } catch(e) {
    app.toast('Failed to delete coupon', 'error');
  }
}

/* ── COUPON MODAL & SAVE ────────────────────────────────────────────────── */
function openCouponModal() {
  document.getElementById('couponForm').reset();
  document.getElementById('cm_id').value = '';
  document.getElementById('couponModalTitle').textContent = 'Add New Coupon';
  document.getElementById('couponModal').classList.remove('hidden');
}

function closeCouponModal() {
  document.getElementById('couponModal').classList.add('hidden');
}

// ─── ANALYTICS ───────────────────────────────────────────────────────────
function renderAnalytics() {
  // 1. Revenue Chart
  const dates = {};
  allOrders.filter(o => o.status === 'delivered').forEach(o => {
    const d = o.date;
    if(!dates[d]) dates[d] = 0;
    dates[d] += o.total;
  });
  
  const sortedDates = Object.keys(dates).sort().slice(-30);
  if (sortedDates.length > 0) {
    const ctx = document.getElementById('adminRevenueChart');
    if (ctx) {
      if (window.adminRevChart) window.adminRevChart.destroy();
      window.adminRevChart = new Chart(ctx, {
        type: 'bar',
        data: {
          labels: sortedDates.map(d => d.slice(5)),
          datasets: [{
            label: 'Daily Revenue (₹)',
            data: sortedDates.map(d => dates[d]),
            backgroundColor: 'rgba(37, 99, 235, 0.8)',
            borderRadius: 4
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            y: { beginAtZero: true, grid: { color: 'rgba(255,255,255,0.05)' } },
            x: { grid: { display: false } }
          }
        }
      });
    }
  }

  // 2. High Risk Stores
  const riskList = document.getElementById('highRiskStoresList');
  if (!riskList) return;

  const risks = allStores.map(store => {
    const risk = app.calculateStoreRisk(store);
    return { ...store, risk };
  }).filter(s => s.risk.level === 'High' || s.risk.level === 'Medium')
    .sort((a, b) => b.risk.score - a.risk.score);

  if (risks.length === 0) {
    riskList.innerHTML = `<p class="text-sm text-green-600 font-bold"><i class="fas fa-check-circle"></i> All stores have healthy credit standing.</p>`;
    return;
  }

  riskList.innerHTML = risks.map(s => `
    <div class="flex items-center justify-between p-3 border-b border-gray-100 last:border-0" style="border-color:var(--border)">
      <div>
        <div class="font-bold text-sm" style="color:var(--gray-900)">${s.name}</div>
        <div class="text-xs" style="color:var(--gray-500)">Phone: ${s.phone}</div>
      </div>
      <div class="text-right">
        <div class="badge badge-${s.risk.color}">${s.risk.level} Risk</div>
        <div class="text-xs mt-1" style="color:var(--gray-500)">${s.risk.score}% Utilized</div>
      </div>
    </div>
  `).join('');
}

function editCoupon(id) {
  const c = allCoupons.find(x => x.id === id);
  if (!c) return;
  document.getElementById('cm_id').value     = c.id;
  document.getElementById('cm_code').value   = c.code;
  document.getElementById('cm_type').value   = c.type;
  document.getElementById('cm_value').value  = c.value;
  document.getElementById('cm_min').value    = c.minOrderValue || 0;
  document.getElementById('cm_active').checked = c.active;
  document.getElementById('couponModalTitle').textContent = 'Edit Coupon';
  document.getElementById('couponModal').classList.remove('hidden');
}

async function saveCoupon(e) {
  e.preventDefault();
  const id  = document.getElementById('cm_id').value;
  const btn = document.getElementById('saveCouponBtn');
  btn.innerHTML = '<i class="fas fa-circle-notch anim-spin"></i>';
  btn.disabled  = true;

  const data = {
    code:          document.getElementById('cm_code').value.trim().toUpperCase(),
    type:          document.getElementById('cm_type').value,
    value:         parseFloat(document.getElementById('cm_value').value),
    minOrderValue: parseFloat(document.getElementById('cm_min').value) || 0,
    active:        document.getElementById('cm_active').checked
  };

  try {
    if (id) {
      await app.updateCoupon(id, data);
      app.toast('Coupon updated', 'success');
    } else {
      await app.addCoupon(data);
      app.toast('Coupon added', 'success');
    }
    closeCouponModal();
  } catch(err) {
    app.toast('Error saving coupon', 'error');
  } finally {
    btn.innerHTML = 'Save Coupon';
    btn.disabled  = false;
  }
}

/* ── STATUS UPDATE ──────────────────────────────────────────────────────── */
async function updateStatus(orderId, newStatus) {
  try {
    await app.updateOrderStatus(orderId, newStatus);
    app.toast(`Order ${orderId} → ${newStatus}`, 'success');
  } catch(e) {
    app.toast('Failed to update status', 'error');
  }
}

/* ── DELETE STORE ───────────────────────────────────────────────────────── */
async function deleteStore(storeId, storeName) {
  if (!confirm(`Delete store "${storeName}"?\n\nThis removes their store profile. They won't be able to use the app.`)) return;
  try {
    await app.db.collection('stores').doc(storeId).delete();
    app.toast(`Store "${storeName}" deleted`, 'success');
  } catch(e) {
    console.error(e);
    app.toast('Failed to delete store', 'error');
  }
}

/* ── DELETE PRODUCT ─────────────────────────────────────────────────────── */
async function deleteProduct(id) {
  if (!confirm('Delete this product? This cannot be undone.')) return;
  try {
    await app.deleteProduct(id);
    app.toast('Product deleted', 'success');
  } catch(e) {
    app.toast('Failed to delete', 'error');
  }
}

/* ── EDIT / OPEN PRODUCT MODAL ──────────────────────────────────────────── */
function editProduct(id) {
  const p = allProducts.find(x => x.id === id);
  if (!p) return;
  document.getElementById('pm_id').value    = p.id;
  document.getElementById('pm_name').value  = p.name;
  document.getElementById('pm_price').value = p.price;
  document.getElementById('pm_mrp').value   = p.mrp;
  document.getElementById('pm_stock').value = p.stock;
  document.getElementById('pm_moq').value   = p.moq;
  document.getElementById('pm_cat').value   = p.category;
  document.getElementById('pm_brand').value = p.brand;
  document.getElementById('pm_unit').value  = p.unit;
  if (p.image) {
    setImageUrl(p.image, 'Existing image');
    document.getElementById('pm_image_url').value = p.image;
  } else {
    clearImage(null);
  }
  document.getElementById('modalTitle').textContent = 'Edit Product';
  document.getElementById('productModal').classList.remove('hidden');
}

function openProductModal() {
  document.getElementById('productForm').reset();
  document.getElementById('pm_id').value = '';
  clearImage(null);
  document.getElementById('modalTitle').textContent = 'Add New Product';
  document.getElementById('productModal').classList.remove('hidden');
}

function closeProductModal() {
  document.getElementById('productModal').classList.add('hidden');
}

/* ── CLOUDINARY IMAGE UPLOAD ────────────────────────────────────────────── */
function openCloudinaryWidget() {
  if (!CLOUDINARY_CLOUD_NAME) {
    // Fallback: let them use the URL input
    app.toast('Tip: Set CLOUDINARY_CLOUD_NAME in admin.js to enable image uploads', 'info');
    document.getElementById('pm_image_url').focus();
    return;
  }
  const widget = cloudinary.createUploadWidget({
    cloudName:    CLOUDINARY_CLOUD_NAME,
    uploadPreset: CLOUDINARY_UPLOAD_PRESET,
    sources:      ['local', 'url', 'camera'],
    multiple:     false,
    maxFileSize:  3000000,
    clientAllowedFormats: ['jpg', 'jpeg', 'png', 'webp'],
    cropping:     false,
    styles: { palette: { window:'#FFFFFF', windowBorder:'#E2E8F0', tabIcon:'#1a44c2',
      inactiveTabIcon:'#94A3B8', menuIcons:'#1a44c2', link:'#1a44c2', action:'#e85d04',
      inProgress:'#1a44c2', complete:'#16a34a', error:'#dc2626', textDark:'#0f172a',
      textLight:'#FFFFFF' }}
  }, (error, result) => {
    if (!error && result.event === 'success') {
      setImageUrl(result.info.secure_url, result.info.original_filename);
    }
  });
  widget.open();
}

function setImageUrl(url, name) {
  document.getElementById('pm_image').value = url;
  const img = document.getElementById('pm_preview_img');
  img.src = url;
  document.getElementById('imgUploadName').textContent = name || 'Image ready';
  document.getElementById('imgUploadPlaceholder').style.display = 'none';
  document.getElementById('imgUploadPreview').style.display    = 'block';
  document.getElementById('imgUploadArea').classList.add('has-image');
}

function setImageFromUrl(url) {
  if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
    setImageUrl(url, 'From URL');
  } else if (!url) {
    clearImage(null);
  }
}

function clearImage(e) {
  if (e) e.stopPropagation();
  document.getElementById('pm_image').value = '';
  document.getElementById('pm_image_url').value = '';
  document.getElementById('imgUploadPlaceholder').style.display = 'block';
  document.getElementById('imgUploadPreview').style.display    = 'none';
  document.getElementById('imgUploadArea').classList.remove('has-image');
}

/* ── SAVE PRODUCT ───────────────────────────────────────────────────────── */
async function saveProduct(e) {
  e.preventDefault();
  const id  = document.getElementById('pm_id').value;
  const btn = document.getElementById('saveProdBtn');
  btn.innerHTML = '<i class="fas fa-circle-notch anim-spin"></i>';
  btn.disabled  = true;

  const data = {
    name:     document.getElementById('pm_name').value.trim(),
    price:    parseFloat(document.getElementById('pm_price').value),
    mrp:      parseFloat(document.getElementById('pm_mrp').value),
    stock:    parseInt(document.getElementById('pm_stock').value),
    moq:      parseInt(document.getElementById('pm_moq').value),
    category: document.getElementById('pm_cat').value,
    brand:    document.getElementById('pm_brand').value.trim(),
    unit:     document.getElementById('pm_unit').value.trim(),
    image:    document.getElementById('pm_image').value.trim()
  };

  try {
    if (id) {
      await app.updateProduct(id, data);
      app.toast('Product updated', 'success');
    } else {
      await app.addProduct(data);
      app.toast('Product added', 'success');
    }
    closeProductModal();
  } catch(err) {
    app.toast('Error saving product: ' + (err.message || ''), 'error');
  } finally {
    btn.innerHTML = 'Save Product';
    btn.disabled  = false;
  }
}


/* ── EXPORT ORDERS CSV ──────────────────────────────────────────────────── */
function exportOrdersCSV() {
  if (!allOrders.length) { app.toast('No orders to export', 'info'); return; }
  const payLabels = { credit: 'Store Credit', upi: 'UPI', cod: 'Cash on Delivery' };
  const headers = ['Order ID','Store','Email','Date','Status','Payment','Total'];
  const rows = allOrders.map(o => [
    o.id,
    (o.storeName || '').replace(/,/g,' '),
    (o.storeEmail || ''),
    o.date || '',
    o.status || '',
    payLabels[o.paymentMethod] || o.paymentMethod || '',
    o.total || 0
  ]);
  const csv  = [headers, ...rows].map(r => r.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url;
  a.download = 'SupplyLink_Orders_' + new Date().toISOString().split('T')[0] + '.csv';
  document.body.appendChild(a); a.click();
  setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 100);
  app.toast('Orders exported as CSV', 'success');
}

/* ── OVERVIEW CHARTS ────────────────────────────────────────────────────── */
function renderOverviewCharts() {
  const dates = {};
  for (let i = 13; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    dates[d.toISOString().split('T')[0]] = 0;
  }
  allOrders.filter(o => o.status === 'delivered' && dates.hasOwnProperty(o.date))
    .forEach(o => { dates[o.date] = (dates[o.date] || 0) + (o.total || 0); });

  const revCtx = document.getElementById('overviewRevenueChart');
  if (revCtx) {
    if (window._ovRevChart) window._ovRevChart.destroy();
    window._ovRevChart = new Chart(revCtx, {
      type: 'bar',
      data: { labels: Object.keys(dates).map(d => d.slice(5)),
        datasets: [{ label: 'Revenue', data: Object.values(dates), backgroundColor: 'rgba(37,99,235,0.75)', borderRadius: 5 }] },
      options: { responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true }, x: { grid: { display: false } } } }
    });
  }

  const sc = {};
  allOrders.forEach(o => { sc[o.status] = (sc[o.status] || 0) + 1; });
  const donutCtx = document.getElementById('overviewDonutChart');
  if (donutCtx && Object.keys(sc).length) {
    if (window._ovDonutChart) window._ovDonutChart.destroy();
    const colors = { processing:'#3b82f6', packed:'#f59e0b', shipped:'#f97316', delivered:'#16a34a', cancelled:'#ef4444' };
    const labels = Object.keys(sc);
    window._ovDonutChart = new Chart(donutCtx, {
      type: 'doughnut',
      data: { labels, datasets: [{ data: labels.map(l => sc[l]), backgroundColor: labels.map(l => colors[l] || '#94a3b8'), borderWidth: 2 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: '65%', plugins: { legend: { display: false } } }
    });
    const legend = document.getElementById('donutLegend');
    if (legend) legend.innerHTML = labels.map(l =>
      '<span style="display:inline-flex;align-items:center;gap:4px;background:var(--gray-100);padding:3px 8px;border-radius:99px;font-size:11px">' +
      '<span style="width:8px;height:8px;border-radius:50%;background:' + (colors[l]||'#94a3b8') + ';display:inline-block"></span>' +
      l + ' (' + sc[l] + ')</span>').join('');
  }

  const todayStr = new Date().toISOString().split('T')[0];
  const todayRev = allOrders.filter(o => o.date === todayStr && o.status === 'delivered').reduce((s,o) => s + (o.total||0), 0);
  const todayEl = document.getElementById('kpiTodayRev');
  if (todayEl) todayEl.textContent = 'Today: ' + app.format(todayRev);

  const lowCount = allProducts.filter(p => p.stock < (p.moq||1)*2).length;
  const lsEl = document.getElementById('kpiLowStock');
  if (lsEl) lsEl.textContent = lowCount > 0 ? '⚠️ ' + lowCount + ' low stock' : '✅ All in stock';
}

/* ── FULL ANALYTICS ─────────────────────────────────────────────────────── */
function renderAnalytics() {
  // 30-day revenue
  const dates = {};
  allOrders.filter(o => o.status === 'delivered').forEach(o => { if (o.date) dates[o.date] = (dates[o.date]||0) + (o.total||0); });
  const sortedDates = Object.keys(dates).sort().slice(-30);
  const revCtx = document.getElementById('adminRevenueChart');
  if (revCtx) {
    if (window.adminRevChart) window.adminRevChart.destroy();
    window.adminRevChart = new Chart(revCtx, {
      type: 'bar',
      data: { labels: sortedDates.map(d => d.slice(5)), datasets: [{ label: 'Revenue', data: sortedDates.map(d => dates[d]), backgroundColor: 'rgba(37,99,235,0.8)', borderRadius: 4 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true }, x: { grid: { display: false } } } }
    });
  }

  // Status donut
  const sc2 = {};
  allOrders.forEach(o => { sc2[o.status] = (sc2[o.status]||0) + 1; });
  const sdCtx = document.getElementById('adminStatusDonut');
  if (sdCtx && Object.keys(sc2).length) {
    if (window._adminStatusDonut) window._adminStatusDonut.destroy();
    const c2 = { processing:'#3b82f6', packed:'#f59e0b', shipped:'#f97316', delivered:'#16a34a', cancelled:'#ef4444' };
    const l2 = Object.keys(sc2);
    window._adminStatusDonut = new Chart(sdCtx, {
      type: 'doughnut',
      data: { labels: l2, datasets: [{ data: l2.map(l => sc2[l]), backgroundColor: l2.map(l => c2[l]||'#94a3b8'), borderWidth: 2 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: '60%', plugins: { legend: { display: false } } }
    });
    const sdLeg = document.getElementById('statusDonutLegend');
    if (sdLeg) sdLeg.innerHTML = l2.map(l => '<span style="display:inline-flex;align-items:center;gap:4px;background:var(--gray-100);padding:3px 8px;border-radius:99px;font-size:11px"><span style="width:8px;height:8px;border-radius:50%;background:' + (c2[l]||'#94a3b8') + ';display:inline-block"></span>' + l + ' (' + sc2[l] + ')</span>').join('');
  }

  // Top products
  const pc = {};
  allOrders.forEach(o => (o.items||[]).forEach(i => { pc[i.name] = (pc[i.name]||0) + (i.qty||1); }));
  const top = Object.entries(pc).sort((a,b) => b[1]-a[1]).slice(0,5);
  const tpList = document.getElementById('topProductsList');
  if (tpList) {
    if (!top.length) { tpList.innerHTML = '<p class="text-sm text-secondary">No order data yet.</p>'; }
    else {
      const max = top[0][1]||1;
      tpList.innerHTML = top.map(([name,qty],i) =>
        '<div style="margin-bottom:.85rem"><div style="display:flex;justify-content:space-between;font-size:13px;font-weight:600;margin-bottom:.3rem"><span>' + (i+1) + '. ' + name + '</span><span style="color:var(--primary)">' + qty + ' units</span></div>' +
        '<div style="height:6px;background:var(--gray-100);border-radius:99px;overflow:hidden"><div style="height:100%;width:' + Math.round(qty/max*100) + '%;background:var(--primary);border-radius:99px"></div></div></div>'
      ).join('');
    }
  }

  // Category revenue
  const catRev = {};
  allOrders.filter(o => o.status === 'delivered').forEach(o => {
    (o.items||[]).forEach(i => {
      const prod = allProducts.find(p => p.name === i.name);
      const cat = (prod && prod.category) ? prod.category : 'Other';
      catRev[cat] = (catRev[cat]||0) + (i.price||0)*(i.qty||1);
    });
  });
  const catCtx = document.getElementById('adminCategoryChart');
  if (catCtx) {
    if (window._adminCatChart) window._adminCatChart.destroy();
    const catColors = ['#3b82f6','#f97316','#16a34a','#f59e0b','#8b5cf6','#ef4444'];
    const catLabels = Object.keys(catRev);
    if (catLabels.length) {
      window._adminCatChart = new Chart(catCtx, {
        type: 'bar',
        data: { labels: catLabels, datasets: [{ label: 'Revenue', data: catLabels.map(c => catRev[c]), backgroundColor: catLabels.map((_,i) => catColors[i%catColors.length]), borderRadius: 6 }] },
        options: { responsive: true, maintainAspectRatio: false, indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true }, y: { grid: { display: false } } } }
      });
    }
  }

  // High risk stores
  const riskList = document.getElementById('highRiskStoresList');
  if (!riskList) return;
  const risks = allStores.map(s => ({ ...s, risk: app.calculateStoreRisk(s) }))
    .filter(s => s.risk.level === 'High' || s.risk.level === 'Medium')
    .sort((a,b) => b.risk.score - a.risk.score);
  if (!risks.length) {
    riskList.innerHTML = '<p class="text-sm font-bold" style="color:var(--green-600)"><i class="fas fa-check-circle"></i> All stores have healthy credit standing.</p>';
    return;
  }
  riskList.innerHTML = risks.map(s =>
    '<div style="display:flex;align-items:center;justify-content:space-between;padding:.75rem 0;border-bottom:1px solid var(--border)">' +
    '<div><div style="font-weight:700;font-size:13px">' + s.name + '</div><div style="font-size:12px;color:var(--gray-500)">📞 ' + (s.phone||'—') + '</div></div>' +
    '<div style="text-align:right"><span class="badge badge-' + (s.risk.color==='red'?'red':'yellow') + '">' + s.risk.level + ' Risk</span>' +
    '<div style="font-size:11px;color:var(--gray-500);margin-top:3px">' + s.risk.score + '% utilized</div></div></div>'
  ).join('');
}
