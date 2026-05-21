const fs = require('fs');
const path = 'js/admin.js';
const append = `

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
  const csv  = [headers, ...rows].map(r => r.join(',')).join('\\n');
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
`;
fs.appendFileSync(path, append, 'utf8');
console.log('done');
