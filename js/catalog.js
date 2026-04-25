document.addEventListener('DOMContentLoaded', () => {
  app.checkAuth('store');
  app.initLayout('catalog', 'Product Catalog');

  // Handle URL category param
  const urlCat = new URLSearchParams(window.location.search).get('cat') || 'all';
  currentCategory = urlCat;

  // Setup search
  document.getElementById('searchInput').addEventListener('input', () => renderProducts());

  // Setup category tab buttons (top horizontal chips)
  document.querySelectorAll('.cat-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const cat = btn.dataset.cat;
      setCategory(cat, null);

      // Update tab button styles
      document.querySelectorAll('.cat-filter-btn').forEach(b => {
        b.className = 'btn btn-outline btn-sm flex-shrink-0 cat-filter-btn';
      });
      btn.className = 'btn btn-primary btn-sm flex-shrink-0 cat-filter-btn';
    });
  });

  // Activate correct tab from URL
  const targetBtn = document.querySelector(`.cat-filter-btn[data-cat="${urlCat}"]`);
  if (targetBtn) {
    document.querySelectorAll('.cat-filter-btn').forEach(b => { b.className = 'btn btn-outline btn-sm flex-shrink-0 cat-filter-btn'; });
    targetBtn.className = 'btn btn-primary btn-sm flex-shrink-0 cat-filter-btn';
  }

  // Load products (real-time if Firebase)
  app.getProducts(products => {
    allProducts = products;
    updateCategoryCounts();
    renderProducts();
  });
});

function updateCategoryCounts() {
  const counts = { all: allProducts.length, fmcg: 0, grains: 0, dairy: 0, snacks: 0, beverages: 0, spices: 0 };
  allProducts.forEach(p => {
    if (p.category && counts[p.category] !== undefined) counts[p.category]++;
  });
  
  for (const cat in counts) {
    const el = document.getElementById(`count_${cat}`);
    if (el) el.textContent = counts[cat] > 0 ? counts[cat] : '';
  }
}

let allProducts = [];
let currentCategory = 'all';

function setCategory(cat, btnEl) {
  currentCategory = cat;
  if (btnEl) {
    document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('active'));
    btnEl.classList.add('active');
  }
  renderProducts();
}

function renderProducts() {
  const query = (document.getElementById('searchInput')?.value || '').toLowerCase();

  let filtered = allProducts.filter(p => {
    const matchCat = currentCategory === 'all' || p.category === currentCategory;
    const matchQ = !query || p.name.toLowerCase().includes(query) || p.brand.toLowerCase().includes(query);
    return matchCat && matchQ;
  });

  const grid = document.getElementById('productGrid');
  const countEl = document.getElementById('resultCount');
  if (countEl) countEl.innerHTML = `<strong>${filtered.length}</strong> product${filtered.length !== 1 ? 's' : ''}`;

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1">
        <div class="empty-state-icon"><i class="fas fa-box-open"></i></div>
        <div class="empty-state-title">No products found</div>
        <p class="empty-state-desc">Try adjusting your search or changing the category filter.</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = filtered.map((p, idx) => {
    const discount = Math.round((p.mrp - p.price) / p.mrp * 100);
    const inCart = app.cart.find(c => c.productId === p.id);
    const isLowStock = p.stock < p.moq * 3;
    const defaultQty = inCart ? inCart.quantity : p.moq;

    return `
      <div class="product-card anim-fade-up delay-${Math.min(idx * 50, 400)}ms" style="animation-delay:${Math.min(idx * 60, 350)}ms">
        <div class="product-img-wrap">
          ${discount >= 5 ? `<span class="product-discount-badge">-${discount}%</span>` : ''}
          <span class="product-moq-badge">MOQ: ${p.moq}</span>
          <img src="${p.image}" alt="${p.name}" loading="lazy" onerror="this.parentNode.innerHTML='<div style=&quot;font-size:40px;opacity:.3&quot;>📦</div>'">
        </div>
        <div class="product-info">
          <div class="product-brand">${p.brand}</div>
          <div class="product-name line-clamp-2">${p.name}</div>
          <div class="product-unit">${p.unit}</div>
          <div class="product-price-row">
            <span class="product-price">${app.format(p.price)}</span>
            <span class="product-mrp">${app.format(p.mrp)}</span>
          </div>
          <div class="product-stock ${isLowStock ? 'low' : 'in'}">${isLowStock ? 'Low Stock' : 'In Stock'}</div>
          <div class="product-add-row">
            <div class="qty-stepper">
              <button onclick="changeQty('${p.id}', ${p.moq}, -${p.moq})">−</button>
              <input id="qty_${p.id}" type="number" value="${defaultQty}" min="${p.moq}" step="${p.moq}" readonly>
              <button onclick="changeQty('${p.id}', ${p.moq}, ${p.moq})">+</button>
            </div>
            <button class="add-btn ${inCart ? 'added' : ''}" id="addbtn_${p.id}" onclick="handleAddToCart('${p.id}')">
              <i class="fas ${inCart ? 'fa-check' : 'fa-cart-plus'}"></i>
              ${inCart ? 'Added' : 'Add'}
            </button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function changeQty(productId, moq, delta) {
  const input = document.getElementById(`qty_${productId}`);
  if (!input) return;
  let v = parseInt(input.value) + delta;
  if (v < moq) v = moq;
  input.value = v;
}

function handleAddToCart(productId) {
  const product = allProducts.find(p => p.id === productId);
  if (!product) return;
  const qty = parseInt(document.getElementById(`qty_${productId}`)?.value || product.moq);
  
  app.addToCart(product, qty);

  const btn = document.getElementById(`addbtn_${productId}`);
  if (btn) {
    btn.innerHTML = '<i class="fas fa-check"></i> Added';
    btn.classList.add('added');
    setTimeout(() => {
      btn.innerHTML = '<i class="fas fa-cart-plus"></i> Update';
    }, 2000);
  }
}
