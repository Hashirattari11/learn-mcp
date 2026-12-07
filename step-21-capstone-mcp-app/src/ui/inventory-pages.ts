export function esc(s: unknown): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function pageHeader(eyebrow: string, title: string, desc: string, actions = ""): string {
  return `<div class="page-header">
    <div class="page-header-main">
      <div class="page-eyebrow">${esc(eyebrow)}</div>
      <h1 class="page-title">${esc(title)}</h1>
      <p class="page-description">${desc}</p>
    </div>
    ${actions ? `<div class="page-actions">${actions}</div>` : ""}
  </div>`;
}

const baseJs = `
async function api(path, opts={}) {
  const res = await fetch(path, { headers: { 'content-type': 'application/json', ...(opts.headers||{}) }, ...opts });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = { ok:false, error:{message:text||'Request failed'} }; }
  if (!res.ok || data.ok === false) throw new Error(data?.error?.message || 'Request failed');
  return data.data;
}
function showMsg(el, text, ok) { el.textContent=text; el.className = ok ? 'notice notice-ok' : 'notice notice-error'; el.style.display='block'; }
function showToast(msg) {
  const root = document.getElementById('toast-root');
  const t = document.createElement('div'); t.className='toast'; t.textContent=msg; root.appendChild(t);
  setTimeout(()=>t.remove(), 2600);
}
function esc(s){ return String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
function fmtMoney(cents){ const n=Number(cents); return Number.isFinite(n) ? (n/100).toFixed(2) : '-'; }
async function loadSupplierOptions(selectId, selected) { const el=document.getElementById(selectId); if(!el) return; try { const rows=await api('/api/app/suppliers'); el.innerHTML='<option value="">Select supplier</option>' + rows.map(s=>'<option value="'+esc(s.supplier_id)+'"'+(selected===s.supplier_id?' selected':'')+'>'+esc(s.name)+' ('+esc(s.supplier_code)+')</option>').join(''); if(selected) el.value=selected; } catch { el.innerHTML='<option value="">Could not load suppliers</option>'; } }
async function loadProductOptions(selectId, selected) { const el=document.getElementById(selectId); if(!el) return; try { const rows=await api('/api/app/products'); el.innerHTML='<option value="">Select product</option>' + rows.map(p=>'<option value="'+esc(p.product_id)+'"'+(selected===p.product_id?' selected':'')+'>'+esc(p.name)+' ('+esc(p.sku)+')</option>').join(''); if(selected) el.value=selected; } catch { el.innerHTML='<option value="">Could not load products</option>'; } }

`;

export function renderProductsPage(): string {
  return `${pageHeader("Inventory", "Products", "Manage the products your organization stocks and reorders.", `<button class="btn btn-primary" id="newProductBtn" type="button">Add product</button>`)}
  <div id="pageMsg" class="notice" style="display:none;margin-bottom:16px;"></div>
  <section class="section-card">
    <div class="section-head">
      <div><h2 class="section-title">Product catalog</h2><p class="section-sub">Active and archived products for this workspace.</p></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
        <input id="searchInput" class="input" placeholder="Search by name or SKU" aria-label="Search products" style="min-width:220px;">
        <select id="statusFilter" class="input" aria-label="Filter by status"><option value="true">Active</option><option value="all">All</option><option value="false">Archived</option></select>
      </div>
    </div>
    <div class="section-body">
      <div class="table-wrap" tabindex="0" role="region" aria-label="Products table">
        <table class="table"><thead><tr><th>SKU</th><th>Name</th><th>Category</th><th>Unit cost</th><th>Reorder point</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody id="productsBody"><tr><td colspan="7" class="table-empty">Loading products...</td></tr></tbody></table>
      </div>
    </div>
  </section>

  <dialog id="productDialog" class="modal">
    <form id="productForm" method="dialog" class="modal-card">
      <div class="modal-head"><h2 id="productDialogTitle">Add product</h2><button type="button" class="icon-btn" id="closeProductDialog" aria-label="Close">✕</button></div>
      <div class="modal-body grid-form">
        <input type="hidden" id="productId">
        <label>SKU<input id="pSku" class="input" required maxlength="80"></label>
        <label>Name<input id="pName" class="input" required maxlength="200"></label>
        <label>Category<input id="pCategory" class="input" maxlength="80" placeholder="general"></label>
        <label>Supplier<select id="pSupplierId" class="input" required><option value="">Loading suppliers...</option></select></label>
        <label>Unit cost (cents)<input id="pCost" class="input" type="number" min="0" required></label>
        <label>Reorder point<input id="pReorderPoint" class="input" type="number" min="0" value="0"></label>
        <label>Reorder qty<input id="pReorderQty" class="input" type="number" min="1" value="1"></label>
        <div id="productFormMsg" class="notice" style="display:none;grid-column:1/-1;"></div>
      </div>
      <div class="modal-foot">
        <button type="button" class="btn" id="cancelProductBtn">Cancel</button>
        <button type="submit" class="btn btn-primary" id="saveProductBtn">Save product</button>
      </div>
    </form>
  </dialog>

  <style>
    .input{height:38px;padding:8px 12px;border:1px solid #d7deea;border-radius:10px;background:#fff;font:inherit;font-size:14px;color:#1f2937;width:100%}
    .input:focus{outline:2px solid #b9c7ff;outline-offset:1px;border-color:#9fb2f8}
    .modal{border:0;padding:0;background:transparent;max-width:760px;width:calc(100% - 24px)}
    .modal::backdrop{background:rgba(15,23,42,.35)}
    .modal-card{background:#fff;border:1px solid #e6eaf1;border-radius:16px;box-shadow:0 20px 40px rgba(16,24,40,.18);overflow:hidden}
    .modal-head{display:flex;justify-content:space-between;align-items:center;padding:18px 20px;border-bottom:1px solid #edf0f5}
    .modal-head h2{margin:0;font-size:20px;color:#182235}
    .modal-body{padding:20px}
    .modal-foot{display:flex;justify-content:flex-end;gap:10px;padding:16px 20px;border-top:1px solid #edf0f5;background:#fbfcfe}
    .grid-form{display:grid;grid-template-columns:1fr 1fr;gap:14px}
    .grid-form label{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:#425166}
    .notice-error{background:#fef2f3;border:1px solid #f4c7cd;color:#b13a48}
    .notice-ok{background:#ecf9f2;border:1px solid #cfe8d8;color:#1f7a55}
    @media (max-width:700px){.grid-form{grid-template-columns:1fr}}
  </style>
  <script>${baseJs}
  const body = document.getElementById('productsBody');
  const msg = document.getElementById('pageMsg');
  const dialog = document.getElementById('productDialog');
  const form = document.getElementById('productForm');
  const formMsg = document.getElementById('productFormMsg');
  let products = [];
  async function openDialog(p) {
    formMsg.style.display='none';
    document.getElementById('productDialogTitle').textContent = p ? 'Edit product' : 'Add product';
    await loadSupplierOptions('pSupplierId', p?.supplier_id || '');
    document.getElementById('productId').value = p?.product_id || '';
    document.getElementById('pSku').value = p?.sku || '';
    document.getElementById('pName').value = p?.name || '';
    document.getElementById('pCategory').value = p?.category || '';
    document.getElementById('pSupplierId').value = p?.supplier_id || '';
    document.getElementById('pCost').value = p?.unit_cost_cents ?? '';
    document.getElementById('pReorderPoint').value = p?.reorder_point ?? 0;
    document.getElementById('pReorderQty').value = p?.reorder_qty ?? 1;
    dialog.showModal();
  }
  function closeDialog(){ dialog.close(); }
  async function load() {
    body.innerHTML = '<tr><td colspan="7" class="table-empty">Loading products...</td></tr>';
    try {
      const q = new URLSearchParams();
      const s = document.getElementById('searchInput').value.trim(); if (s) q.set('search', s);
      q.set('active', document.getElementById('statusFilter').value);
      products = await api('/api/app/products?' + q.toString());
      if (!products.length) { body.innerHTML = '<tr><td colspan="7" class="table-empty">No products found. Add a product to get started.</td></tr>'; return; }
      body.innerHTML = products.map(p => '<tr>' +
        '<td style="font-weight:600;color:#24324a">'+esc(p.sku)+'</td>' +
        '<td>'+esc(p.name)+'</td>' +
        '<td>'+esc(p.category||'')+'</td>' +
        '<td>'+fmtMoney(p.unit_cost_cents)+'</td>' +
        '<td>'+esc(p.reorder_point)+'</td>' +
        '<td>'+(p.active ? '<span class="badge badge-ok">Active</span>' : '<span class="badge badge-neutral">Archived</span>')+'</td>' +
        '<td style="white-space:nowrap"><button class="btn" data-edit="'+esc(p.product_id)+'" type="button">Edit</button> ' +
        (p.active ? '<button class="btn" data-archive="'+esc(p.product_id)+'" type="button">Archive</button>' : '') + '</td>' +
      '</tr>').join('');
    } catch (e) { body.innerHTML = '<tr><td colspan="7" class="table-empty">Could not load products.</td></tr>'; showMsg(msg, e.message, false); }
  }
  document.getElementById('newProductBtn').addEventListener('click', () => openDialog(null));
  document.getElementById('closeProductDialog').addEventListener('click', closeDialog);
  document.getElementById('cancelProductBtn').addEventListener('click', closeDialog);
  document.getElementById('searchInput').addEventListener('input', () => { clearTimeout(window.__pT); window.__pT=setTimeout(load, 250); });
  document.getElementById('statusFilter').addEventListener('change', load);
  body.addEventListener('click', async (e) => {
    const t = e.target;
    if (!(t instanceof HTMLElement)) return;
    const editId = t.getAttribute('data-edit');
    if (editId) { const p = products.find(x=>x.product_id===editId); if (p) openDialog(p); }
    const archiveId = t.getAttribute('data-archive');
    if (archiveId) {
      if (!confirm('Archive this product? Historical records will remain, but it will no longer be active.')) return;
      try { await api('/api/app/products/'+encodeURIComponent(archiveId)+'/archive', {method:'POST'}); showToast('Product archived.'); load(); }
      catch (err) { showMsg(msg, err.message, false); }
    }
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); formMsg.style.display='none';
    const id = document.getElementById('productId').value.trim();
    const payload = {
      sku: document.getElementById('pSku').value.trim(),
      name: document.getElementById('pName').value.trim(),
      category: document.getElementById('pCategory').value.trim() || undefined,
      supplierId: document.getElementById('pSupplierId').value.trim(),
      unitCostCents: Number(document.getElementById('pCost').value),
      reorderPoint: Number(document.getElementById('pReorderPoint').value || 0),
      reorderQty: Number(document.getElementById('pReorderQty').value || 1),
    };
    try {
      if (id) await api('/api/app/products/'+encodeURIComponent(id), {method:'PATCH', body: JSON.stringify(payload)});
      else await api('/api/app/products', {method:'POST', body: JSON.stringify(payload)});
      closeDialog(); showToast(id ? 'Product updated.' : 'Product created.'); load();
    } catch (err) { showMsg(formMsg, err.message, false); }
  });
  load();
  </script>`;
}

export function renderStockLevelsPage(): string {
  return `${pageHeader("Inventory", "Stock Levels", "See current on-hand quantities and reorder points for active products.", "")}
  <div id="pageMsg" class="notice" style="display:none;margin-bottom:16px;"></div>
  <section class="section-card">
    <div class="section-head">
      <div><h2 class="section-title">Current stock</h2><p class="section-sub">Live stock levels from your inventory records.</p></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
        <input id="searchInput" class="input" placeholder="Search product or SKU" aria-label="Search stock" style="min-width:220px;">
        <select id="stockFilter" class="input" aria-label="Stock filter"><option value="all">All stock</option><option value="low">Low stock only</option></select>
      </div>
    </div>
    <div class="section-body">
      <div class="table-wrap" tabindex="0" role="region" aria-label="Stock levels table">
        <table class="table"><thead><tr><th>Product</th><th>SKU</th><th>On hand</th><th>Reorder point</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody id="stockBody"><tr><td colspan="6" class="table-empty">Loading stock levels...</td></tr></tbody></table>
      </div>
    </div>
  </section>
  <script>${baseJs}
  let rows = [];
  async function load() {
    const body = document.getElementById('stockBody');
    body.innerHTML = '<tr><td colspan="6" class="table-empty">Loading stock levels...</td></tr>';
    try {
      rows = await api('/api/app/stock');
      render();
    } catch(e) { body.innerHTML = '<tr><td colspan="6" class="table-empty">Could not load stock levels.</td></tr>'; showMsg(document.getElementById('pageMsg'), e.message, false); }
  }
  function render() {
    const q = document.getElementById('searchInput').value.trim().toLowerCase();
    const filter = document.getElementById('stockFilter').value;
    const body = document.getElementById('stockBody');
    let list = rows.filter(r => !q || String(r.name||'').toLowerCase().includes(q) || String(r.sku||'').toLowerCase().includes(q));
    list = list.map(r => ({...r, low: Number(r.on_hand) <= Number(r.reorder_point)}));
    if (filter === 'low') list = list.filter(r => r.low);
    if (!list.length) { body.innerHTML = '<tr><td colspan="6" class="table-empty">No stock records found.</td></tr>'; return; }
    body.innerHTML = list.map(r => '<tr>' +
      '<td style="font-weight:600;color:#24324a">'+esc(r.name)+'</td>' +
      '<td>'+esc(r.sku)+'</td>' +
      '<td>'+esc(r.on_hand)+'</td>' +
      '<td>'+esc(r.reorder_point)+'</td>' +
      '<td>'+(r.low ? '<span class="badge badge-warn">Low stock</span>' : '<span class="badge badge-ok">Healthy</span>')+'</td>' +
      '<td class="row-actions"><a class="btn" href="/app/stock-movements?productId='+encodeURIComponent(r.product_id)+'">Movements</a><a class="btn" href="/app/products">Products</a></td>' +
    '</tr>').join('');
  }
  document.getElementById('searchInput').addEventListener('input', render);
  document.getElementById('stockFilter').addEventListener('change', render);
  load();
  </script>`;
}

export function renderStockMovementsPage(): string {
  return `${pageHeader("Inventory", "Stock Movements", "Record and review stock receipts, issues, and adjustments.", `<button class="btn btn-primary" id="newMoveBtn" type="button">Record movement</button>`)}
  <div id="pageMsg" class="notice" style="display:none;margin-bottom:16px;"></div>
  <section class="section-card">
    <div class="section-head">
      <div><h2 class="section-title">Movement history</h2><p class="section-sub">A record of stock changes for this workspace.</p></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
        <select id="typeFilter" class="input" aria-label="Movement type"><option value="">All types</option><option value="received">Received</option><option value="sold">Sold / outgoing</option><option value="adjustment">Adjustment</option></select>
        <input id="productFilter" class="input" placeholder="Filter by product ID" aria-label="Filter by product ID" style="min-width:220px;">
      </div>
    </div>
    <div class="section-body">
      <div class="table-wrap" tabindex="0" role="region" aria-label="Stock movements table">
        <table class="table"><thead><tr><th>Time</th><th>Product</th><th>Type</th><th>Quantity</th><th>Reference</th><th>Note</th></tr></thead>
        <tbody id="movesBody"><tr><td colspan="6" class="table-empty">Loading movements...</td></tr></tbody></table>
      </div>
    </div>
  </section>

  <dialog id="moveDialog" class="modal">
    <form id="moveForm" method="dialog" class="modal-card">
      <div class="modal-head"><h2>Record stock movement</h2><button type="button" class="icon-btn" id="closeMoveDialog" aria-label="Close">✕</button></div>
      <div class="modal-body grid-form">
        <label>Product<select id="mProductId" class="input" required><option value="">Loading products...</option></select></label>
        <label>Movement type<select id="mType" class="input"><option value="received">Received (incoming)</option><option value="sold">Sold (outgoing)</option><option value="adjustment">Adjustment</option></select></label>
        <label>Quantity<input id="mQty" class="input" type="number" required></label>
        <label>Reference ID (optional)<input id="mRef" class="input" maxlength="120"></label>
        <label class="full">Note (optional)<textarea id="mNote" class="input" maxlength="2000"></textarea></label>
        <div id="moveFormMsg" class="notice" style="display:none;grid-column:1/-1;"></div>
      </div>
      <div class="modal-foot">
        <button type="button" class="btn" id="cancelMoveBtn">Cancel</button>
        <button type="submit" class="btn btn-primary">Save movement</button>
      </div>
    </form>
  </dialog>

  <script>${baseJs}
  const params = new URLSearchParams(location.search);
  if (params.get('productId')) document.getElementById('productFilter').value = params.get('productId');
  async function load() {
    const body = document.getElementById('movesBody');
    body.innerHTML = '<tr><td colspan="6" class="table-empty">Loading movements...</td></tr>';
    try {
      const q = new URLSearchParams();
      const type = document.getElementById('typeFilter').value; if (type) q.set('movementType', type);
      const pid = document.getElementById('productFilter').value.trim(); if (pid) q.set('productId', pid);
      const rows = await api('/api/app/stock-movements?' + q.toString());
      if (!rows.length) { body.innerHTML = '<tr><td colspan="6" class="table-empty">No stock movements found.</td></tr>'; return; }
      body.innerHTML = rows.map(r => '<tr>' +
        '<td>'+esc(new Date(r.occurred_at || r.created_at).toLocaleString())+'</td>' +
        '<td><div style="font-weight:600;color:#24324a">'+esc(r.name||r.product_id)+'</div><div class="muted" style="font-size:12px">'+esc(r.sku||'')+'</div></td>' +
        '<td>'+esc(String(r.movement_type||'').replace('_',' '))+'</td>' +
        '<td>'+esc(r.quantity)+'</td>' +
        '<td>'+esc(r.reference_id||'')+'</td>' +
        '<td>'+esc(r.note||'')+'</td>' +
      '</tr>').join('');
    } catch(e) { body.innerHTML = '<tr><td colspan="6" class="table-empty">Could not load movements.</td></tr>'; showMsg(document.getElementById('pageMsg'), e.message, false); }
  }
  const dialog = document.getElementById('moveDialog');
  document.getElementById('newMoveBtn').addEventListener('click', async ()=>{ document.getElementById('moveFormMsg').style.display='none'; await loadProductOptions('mProductId'); dialog.showModal(); });
  document.getElementById('closeMoveDialog').addEventListener('click', ()=>dialog.close());
  document.getElementById('cancelMoveBtn').addEventListener('click', ()=>dialog.close());
  document.getElementById('typeFilter').addEventListener('change', load);
  document.getElementById('productFilter').addEventListener('input', ()=>{ clearTimeout(window.__mT); window.__mT=setTimeout(load,250); });
  document.getElementById('moveForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('moveFormMsg'); msg.style.display='none';
    const payload = { productId: document.getElementById('mProductId').value.trim(), movementType: document.getElementById('mType').value, quantity: Number(document.getElementById('mQty').value), referenceId: document.getElementById('mRef').value.trim() || undefined, note: document.getElementById('mNote').value.trim() || undefined };
    try { await api('/api/app/stock-movements', {method:'POST', body: JSON.stringify(payload)}); dialog.close(); showToast('Stock movement recorded.'); load(); }
    catch(err) { showMsg(msg, err.message, false); }
  });
  load();
  </script>`;
}

export function renderLowStockPage(): string {
  return `${pageHeader("Inventory", "Low Stock", "Products at or below their reorder point. Use this list to start a reorder purchase order.", `<a class="btn btn-primary" href="/app/reorder">Start reorder</a>`)}
  <div id="pageMsg" class="notice" style="display:none;margin-bottom:16px;"></div>
  <section class="section-card">
    <div class="section-head">
      <div><h2 class="section-title">Low-stock products</h2><p class="section-sub">Based on on-hand quantity compared to each product's reorder point.</p></div>
    </div>
    <div class="section-body">
      <div class="table-wrap" tabindex="0" role="region" aria-label="Low stock table">
        <table class="table"><thead><tr><th>Product</th><th>SKU</th><th>On hand</th><th>Reorder point</th><th>Suggested qty</th><th>Actions</th></tr></thead>
        <tbody id="lowBody"><tr><td colspan="6" class="table-empty">Loading low-stock products...</td></tr></tbody></table>
      </div>
    </div>
  </section>
  <script>${baseJs}
  async function load() {
    const body = document.getElementById('lowBody');
    try {
      const rows = await api('/api/app/low-stock');
      if (!rows.length) { body.innerHTML = '<tr><td colspan="6" class="table-empty">No low-stock products right now.</td></tr>'; return; }
      body.innerHTML = rows.map(r => '<tr>' +
        '<td style="font-weight:600;color:#24324a">'+esc(r.name)+'</td><td>'+esc(r.sku)+'</td><td>'+esc(r.on_hand)+'</td><td>'+esc(r.reorder_point)+'</td><td>'+esc(r.suggested_order_qty)+'</td>' +
        '<td class="row-actions"><a class="btn" href="/app/stock-movements?productId='+encodeURIComponent(r.product_id)+'">History</a><a class="btn btn-primary" href="/app/reorder?productId='+encodeURIComponent(r.product_id)+'&qty='+encodeURIComponent(r.suggested_order_qty||r.reorder_qty||1)+'&supplierId='+encodeURIComponent(r.supplier_id||'')+'">Reorder</a></td>' +
      '</tr>').join('');
    } catch(e) { body.innerHTML = '<tr><td colspan="6" class="table-empty">Could not load low-stock products.</td></tr>'; showMsg(document.getElementById('pageMsg'), e.message, false); }
  }
  load();
  </script>`;
}

export function renderSuppliersPage(): string {
  return `${pageHeader("Purchasing", "Suppliers", "Manage suppliers used for inventory purchasing.", `<button class="btn btn-primary" id="newSupplierBtn" type="button">Add supplier</button>`)}
  <div id="pageMsg" class="notice" style="display:none;margin-bottom:16px;"></div>
  <section class="section-card">
    <div class="section-head">
      <div><h2 class="section-title">Supplier directory</h2><p class="section-sub">Suppliers belonging to this workspace.</p></div>
      <div><input id="searchInput" class="input" placeholder="Search suppliers" aria-label="Search suppliers" style="min-width:220px;"></div>
    </div>
    <div class="section-body">
      <div class="table-wrap" tabindex="0" role="region" aria-label="Suppliers table">
        <table class="table"><thead><tr><th>Code</th><th>Name</th><th>Email</th><th>Phone</th><th>Lead time</th><th>Actions</th></tr></thead>
        <tbody id="suppliersBody"><tr><td colspan="6" class="table-empty">Loading suppliers...</td></tr></tbody></table>
      </div>
    </div>
  </section>

  <dialog id="supplierDialog" class="modal">
    <form id="supplierForm" method="dialog" class="modal-card">
      <div class="modal-head"><h2 id="supplierDialogTitle">Add supplier</h2><button type="button" class="icon-btn" id="closeSupplierDialog" aria-label="Close">✕</button></div>
      <div class="modal-body grid-form">
        <input type="hidden" id="supplierId">
        <label>Supplier code<input id="sCode" class="input" required maxlength="80"></label>
        <label>Name<input id="sName" class="input" required maxlength="200"></label>
        <label>Contact email<input id="sEmail" class="input" type="email" maxlength="200"></label>
        <label>Phone<input id="sPhone" class="input" maxlength="60"></label>
        <label>Lead time (days)<input id="sLead" class="input" type="number" min="0" value="7"></label>
        <label class="full">Terms / notes<textarea id="sTerms" class="input" maxlength="4000"></textarea></label>
        <div id="supplierFormMsg" class="notice" style="display:none;grid-column:1/-1;"></div>
      </div>
      <div class="modal-foot"><button type="button" class="btn" id="cancelSupplierBtn">Cancel</button><button type="submit" class="btn btn-primary">Save supplier</button></div>
    </form>
  </dialog>

  <dialog id="supplierDetailDialog" class="modal">
    <div class="modal-card">
      <div class="modal-head"><h2 id="supplierDetailTitle">Supplier details</h2><button type="button" class="icon-btn" id="closeSupplierDetail" aria-label="Close">✕</button></div>
      <div class="modal-body" id="supplierDetailBody"></div>
      <div class="modal-foot"><button type="button" class="btn" id="closeSupplierDetailBtn">Close</button></div>
    </div>
  </dialog>

  <script>${baseJs}
  let suppliers = [];
  async function load() {
    const body = document.getElementById('suppliersBody');
    body.innerHTML = '<tr><td colspan="6" class="table-empty">Loading suppliers...</td></tr>';
    try {
      const q = new URLSearchParams(); const s=document.getElementById('searchInput').value.trim(); if(s) q.set('search',s);
      suppliers = await api('/api/app/suppliers?'+q.toString());
      if (!suppliers.length) { body.innerHTML = '<tr><td colspan="6" class="table-empty">No suppliers found. Add a supplier to get started.</td></tr>'; return; }
      body.innerHTML = suppliers.map(s => '<tr><td style="font-weight:600;color:#24324a">'+esc(s.supplier_code)+'</td><td>'+esc(s.name)+'</td><td>'+esc(s.contact_email||'')+'</td><td>'+esc(s.phone||'')+'</td><td>'+esc(s.lead_time_days)+'</td><td class="row-actions"><button class="btn" data-view="'+esc(s.supplier_id)+'" type="button">View</button><button class="btn" data-edit="'+esc(s.supplier_id)+'" type="button">Edit</button></td></tr>').join('');
    } catch(e) { body.innerHTML = '<tr><td colspan="6" class="table-empty">Could not load suppliers.</td></tr>'; showMsg(document.getElementById('pageMsg'), e.message, false); }
  }
  const dialog = document.getElementById('supplierDialog');
  function openDialog(s) {
    document.getElementById('supplierFormMsg').style.display='none';
    document.getElementById('supplierDialogTitle').textContent = s ? 'Edit supplier' : 'Add supplier';
    document.getElementById('supplierId').value = s?.supplier_id || '';
    document.getElementById('sCode').value = s?.supplier_code || '';
    document.getElementById('sName').value = s?.name || '';
    document.getElementById('sEmail').value = s?.contact_email || '';
    document.getElementById('sPhone').value = s?.phone || '';
    document.getElementById('sLead').value = s?.lead_time_days ?? 7;
    document.getElementById('sTerms').value = s?.terms_note || '';
    dialog.showModal();
  }
  document.getElementById('newSupplierBtn').addEventListener('click', ()=>openDialog(null));
  document.getElementById('closeSupplierDialog').addEventListener('click', ()=>dialog.close());
  document.getElementById('cancelSupplierBtn').addEventListener('click', ()=>dialog.close());
  document.getElementById('searchInput').addEventListener('input', ()=>{ clearTimeout(window.__sT); window.__sT=setTimeout(load,250); });
  document.getElementById('suppliersBody').addEventListener('click', async (e) => {
    const t = e.target; if (!(t instanceof HTMLElement)) return;
    const editId = t.getAttribute('data-edit'); if (editId) { const s=suppliers.find(x=>x.supplier_id===editId); if(s) openDialog(s); }
    const viewId = t.getAttribute('data-view');
    if (viewId) {
      try {
        const s = await api('/api/app/suppliers/'+encodeURIComponent(viewId));
        document.getElementById('supplierDetailTitle').textContent = s.name || 'Supplier details';
        const pos = (s.purchase_orders||[]).map(p=>'<li>'+esc(p.po_number)+' - '+esc(p.status)+'</li>').join('') || '<li class="muted">No purchase orders for this supplier.</li>';
        document.getElementById('supplierDetailBody').innerHTML = '<div class="grid-form">' +
          '<div class="field"><span class="muted">Code</span><div>'+esc(s.supplier_code)+'</div></div>' +
          '<div class="field"><span class="muted">Name</span><div>'+esc(s.name)+'</div></div>' +
          '<div class="field"><span class="muted">Email</span><div>'+esc(s.contact_email||'-')+'</div></div>' +
          '<div class="field"><span class="muted">Phone</span><div>'+esc(s.phone||'-')+'</div></div>' +
          '<div class="field full"><span class="muted">Terms / notes</span><div>'+esc(s.terms_note||'-')+'</div></div>' +
          '<div class="field full"><span class="muted">Associated purchase orders</span><ul style="margin:6px 0 0;padding-left:18px">'+pos+'</ul></div>' +
        '</div>';
        document.getElementById('supplierDetailDialog').showModal();
      } catch(err) { showMsg(document.getElementById('pageMsg'), err.message, false); }
    }
  });
  document.getElementById('closeSupplierDetail').addEventListener('click', ()=>document.getElementById('supplierDetailDialog').close());
  document.getElementById('closeSupplierDetailBtn').addEventListener('click', ()=>document.getElementById('supplierDetailDialog').close());
  document.getElementById('supplierForm').addEventListener('submit', async (e) => {
    e.preventDefault(); const msg=document.getElementById('supplierFormMsg'); msg.style.display='none';
    const id=document.getElementById('supplierId').value.trim();
    const payload = { supplierCode: document.getElementById('sCode').value.trim(), name: document.getElementById('sName').value.trim(), contactEmail: document.getElementById('sEmail').value.trim() || undefined, phone: document.getElementById('sPhone').value.trim() || undefined, leadTimeDays: Number(document.getElementById('sLead').value || 0), termsNote: document.getElementById('sTerms').value.trim() || undefined };
    try {
      if (id) await api('/api/app/suppliers/'+encodeURIComponent(id), {method:'PATCH', body: JSON.stringify(payload)});
      else await api('/api/app/suppliers', {method:'POST', body: JSON.stringify(payload)});
      dialog.close(); showToast(id ? 'Supplier updated.' : 'Supplier created.'); load();
    } catch(err) { showMsg(msg, err.message, false); }
  });
  load();
  </script>`;
}

export function renderPurchaseOrdersPage(): string {
  return `${pageHeader("Purchasing", "Purchase Orders", "Create and track purchase orders for supplier replenishment.", `<button class="btn btn-primary" id="newPoBtn" type="button">New purchase order</button>`)}
  <div id="pageMsg" class="notice" style="display:none;margin-bottom:16px;"></div>
  <section class="section-card">
    <div class="section-head">
      <div><h2 class="section-title">Purchase orders</h2><p class="section-sub">Orders created by this workspace.</p></div>
      <div><select id="statusFilter" class="input" aria-label="Status filter"><option value="">All statuses</option><option value="draft">Draft</option><option value="submitted">Submitted</option><option value="approved">Approved</option><option value="ordered">Ordered</option><option value="received">Received</option><option value="cancelled">Cancelled</option></select></div>
    </div>
    <div class="section-body">
      <div class="table-wrap" tabindex="0" role="region" aria-label="Purchase orders table">
        <table class="table"><thead><tr><th>PO #</th><th>Supplier</th><th>Status</th><th>Expected</th><th>Actions</th></tr></thead>
        <tbody id="poBody"><tr><td colspan="5" class="table-empty">Loading purchase orders...</td></tr></tbody></table>
      </div>
    </div>
  </section>

  <dialog id="poDialog" class="modal">
    <form id="poForm" method="dialog" class="modal-card">
      <div class="modal-head"><h2>Create purchase order</h2><button type="button" class="icon-btn" id="closePoDialog" aria-label="Close">✕</button></div>
      <div class="modal-body grid-form">
        <label>Supplier<select id="poSupplierId" class="input" required><option value="">Loading suppliers...</option></select></label>
        <label>PO number<input id="poNumber" class="input" required maxlength="80"></label>
        <label>Expected date (optional)<input id="poExpected" class="input" type="date"></label>
        <label class="full">Notes<textarea id="poNotes" class="input" maxlength="4000"></textarea></label>
        <div class="full" style="border-top:1px solid #edf0f5;padding-top:14px;margin-top:4px;"><strong>Line item (first item)</strong><p class="muted" style="margin:6px 0 0;font-size:12px;">Add one or more items now. You can add more draft items later by API/service extension; this form supports a single initial item for simplicity.</p></div>
        <label>Product<select id="poProductId" class="input" required><option value="">Loading products...</option></select></label>
        <label>Quantity<input id="poQty" class="input" type="number" min="1" value="1" required></label>
        <label>Unit cost (cents, optional)<input id="poUnitCost" class="input" type="number" min="0" placeholder="Use product default"></label>
        <div id="poFormMsg" class="notice" style="display:none;grid-column:1/-1;"></div>
      </div>
      <div class="modal-foot"><button type="button" class="btn" id="cancelPoBtn">Cancel</button><button type="submit" class="btn btn-primary">Create purchase order</button></div>
    </form>
  </dialog>

  <dialog id="poDetailDialog" class="modal">
    <div class="modal-card">
      <div class="modal-head"><h2 id="poDetailTitle">Purchase order</h2><button type="button" class="icon-btn" id="closePoDetail" aria-label="Close">✕</button></div>
      <div class="modal-body" id="poDetailBody"></div>
      <div class="modal-foot" id="poDetailFoot"><button type="button" class="btn" id="closePoDetailBtn">Close</button></div>
    </div>
  </dialog>

  <script>${baseJs}
  async function load() {
    const body = document.getElementById('poBody');
    body.innerHTML = '<tr><td colspan="5" class="table-empty">Loading purchase orders...</td></tr>';
    try {
      const q = new URLSearchParams(); const s=document.getElementById('statusFilter').value; if(s) q.set('status',s);
      const rows = await api('/api/app/purchase-orders?'+q.toString());
      if (!rows.length) { body.innerHTML = '<tr><td colspan="5" class="table-empty">No purchase orders found.</td></tr>'; return; }
      body.innerHTML = rows.map(r => '<tr><td style="font-weight:600;color:#24324a">'+esc(r.po_number)+'</td><td>'+esc(r.supplier_name||r.supplier_id)+'</td><td>'+esc(r.status)+'</td><td>'+esc(r.expected_at? new Date(r.expected_at).toLocaleDateString() : '-')+'</td><td class="row-actions"><button class="btn" data-view="'+esc(r.po_id)+'" type="button">View</button></td></tr>').join('');
    } catch(e) { body.innerHTML = '<tr><td colspan="5" class="table-empty">Could not load purchase orders.</td></tr>'; showMsg(document.getElementById('pageMsg'), e.message, false); }
  }
  function nextStatuses(status) {
    const map = {draft:['submitted','cancelled'], submitted:['approved','cancelled'], approved:['ordered','cancelled'], ordered:['cancelled'], partially_received:[], received:[], cancelled:[]};
    return map[status] || [];
  }
  async function openDetail(id) {
    try {
      const po = await api('/api/app/purchase-orders/'+encodeURIComponent(id));
      document.getElementById('poDetailTitle').textContent = 'Purchase order ' + (po.po_number || '');
      const receivable = ['submitted','approved','ordered','partially_received'].includes(String(po.status));
      const items = (po.items||[]).map(i => {
        const remaining = Number(i.quantity) - Number(i.received_quantity||0);
        const cell = receivable && remaining > 0
          ? '<input class="input recv-qty" data-item="'+esc(i.po_item_id)+'" type="number" min="0" max="'+remaining+'" value="'+remaining+'" style="max-width:110px;">'
          : '<span class="muted">'+esc(i.received_quantity||0)+' received</span>';
        return '<tr><td>'+esc(i.name||i.product_id)+'</td><td>'+esc(i.sku||'')+'</td><td>'+esc(i.quantity)+'</td><td>'+esc(i.received_quantity||0)+'</td><td>'+fmtMoney(i.unit_cost_cents)+'</td><td>'+fmtMoney(i.line_total_cents ?? (Number(i.quantity)*Number(i.unit_cost_cents)))+'</td><td>'+cell+'</td></tr>';
      }).join('') || '<tr><td colspan="7" class="table-empty">No line items.</td></tr>';
      const actions = nextStatuses(po.status).map(s => '<button class="btn" data-status="'+esc(s)+'" data-po="'+esc(po.po_id)+'" type="button">Mark '+esc(s)+'</button>').join(' ');
      document.getElementById('poDetailBody').innerHTML = '<div class="grid-form" style="margin-bottom:16px;">' +
        '<div class="field"><span class="muted">Supplier</span><div>'+esc(po.supplier_name||po.supplier_id)+'</div></div>' +
        '<div class="field"><span class="muted">Status</span><div>'+esc(po.status)+'</div></div>' +
        '<div class="field"><span class="muted">Expected</span><div>'+esc(po.expected_at? new Date(po.expected_at).toLocaleDateString() : '-')+'</div></div>' +
        '<div class="field"><span class="muted">Total (server-calculated)</span><div>'+fmtMoney(po.total_cents)+'</div></div>' +
        '<div class="field full"><span class="muted">Notes</span><div>'+esc(po.notes||'-')+'</div></div>' +
        '</div>' +
        '<div class="table-wrap"><table class="table"><thead><tr><th>Product</th><th>SKU</th><th>Qty</th><th>Received</th><th>Unit cost</th><th>Line total</th><th>Receive now</th></tr></thead><tbody>'+items+'</tbody></table></div>' +
        '<p class="muted" style="margin-top:12px;font-size:12px;">Totals are calculated by the server from stored line items. Receiving increases stock once per received unit.</p>';
      document.getElementById('poDetailFoot').innerHTML = '<button type="button" class="btn" id="closePoDetailBtn2">Close</button>' + (receivable ? '<button type="button" class="btn btn-primary" id="receivePoBtn">Receive</button>' : '') + (actions ? '<div class="row-actions">'+actions+'</div>' : '');
      document.getElementById('closePoDetailBtn2').addEventListener('click', ()=>document.getElementById('poDetailDialog').close());
      document.getElementById('poDetailFoot').querySelectorAll('[data-status]').forEach(btn => btn.addEventListener('click', async () => {
        const status = btn.getAttribute('data-status'); const poId = btn.getAttribute('data-po');
        if (!status || !poId) return;
        const label = status === 'cancelled' ? 'Cancel this purchase order?' : 'Update status to "'+status+'"?';
        if (!confirm(label)) return;
        try { await api('/api/app/purchase-orders/'+encodeURIComponent(poId), {method:'PATCH', body: JSON.stringify({status})}); showToast('Purchase order updated.'); document.getElementById('poDetailDialog').close(); load(); }
        catch(err) { showMsg(document.getElementById('pageMsg'), err.message, false); }
      }));
      const receiveBtn = document.getElementById('receivePoBtn');
      if (receiveBtn) receiveBtn.addEventListener('click', async () => {
        const lines = [...document.querySelectorAll('.recv-qty')]
          .map(inp => ({ poItemId: inp.getAttribute('data-item'), quantity: Number(inp.value) }))
          .filter(x => x.poItemId && x.quantity > 0);
        if (!lines.length) { showToast('Enter at least one quantity to receive.'); return; }
        if (!confirm('Receive these quantities into stock?')) return;
        receiveBtn.disabled = true;
        try {
          await api('/api/app/purchase-orders/'+encodeURIComponent(po.po_id)+'/receive', {method:'POST', body: JSON.stringify({items: lines})});
          showToast('Purchase order received.');
          document.getElementById('poDetailDialog').close();
          load();
        } catch(err) { showMsg(document.getElementById('pageMsg'), err.message, false); receiveBtn.disabled = false; }
      });
      document.getElementById('poDetailDialog').showModal();
    } catch(err) { showMsg(document.getElementById('pageMsg'), err.message, false); }
  }
  document.getElementById('statusFilter').addEventListener('change', load);
  document.getElementById('poBody').addEventListener('click', (e) => { const t=e.target; if(!(t instanceof HTMLElement)) return; const id=t.getAttribute('data-view'); if(id) openDetail(id); });
  const dialog = document.getElementById('poDialog');
  document.getElementById('newPoBtn').addEventListener('click', async ()=>{ document.getElementById('poFormMsg').style.display='none'; document.getElementById('poNumber').value = 'PO-' + Date.now().toString(36).toUpperCase(); await Promise.all([loadSupplierOptions('poSupplierId'), loadProductOptions('poProductId')]); dialog.showModal(); });
  document.getElementById('closePoDialog').addEventListener('click', ()=>dialog.close());
  document.getElementById('cancelPoBtn').addEventListener('click', ()=>dialog.close());
  document.getElementById('closePoDetail').addEventListener('click', ()=>document.getElementById('poDetailDialog').close());
  document.getElementById('poForm').addEventListener('submit', async (e) => {
    e.preventDefault(); const msg=document.getElementById('poFormMsg'); msg.style.display='none';
    const unitCostRaw = document.getElementById('poUnitCost').value;
    const item = { productId: document.getElementById('poProductId').value.trim(), quantity: Number(document.getElementById('poQty').value), ...(unitCostRaw !== '' ? {unitCostCents: Number(unitCostRaw)} : {}) };
    const payload = { supplierId: document.getElementById('poSupplierId').value.trim(), poNumber: document.getElementById('poNumber').value.trim(), expectedAt: document.getElementById('poExpected').value ? new Date(document.getElementById('poExpected').value).toISOString() : undefined, notes: document.getElementById('poNotes').value.trim() || undefined, items: [item] };
    try { await api('/api/app/purchase-orders', {method:'POST', body: JSON.stringify(payload)}); dialog.close(); showToast('Purchase order created.'); load(); }
    catch(err) { showMsg(msg, err.message, false); }
  });
  load();
  </script>`;
}

export function renderReorderPage(): string {
  return `${pageHeader("Purchasing", "Reorder", "Create a purchase order from low-stock products using an existing supplier.", "")}
  <div id="pageMsg" class="notice" style="display:none;margin-bottom:16px;"></div>
  <div class="content-grid">
    <section class="section-card">
      <div class="section-head"><div><h2 class="section-title">Reorder suggestions</h2><p class="section-sub">Suggested quantity subtracts open purchase orders. Approving creates a DRAFT PO only - nothing is sent to the supplier.</p></div></div>
      <div class="section-body">
        <div class="table-wrap" tabindex="0"><table class="table"><thead><tr><th>Product</th><th>On hand</th><th>Reorder point</th><th>On order</th><th>Suggested</th><th>Action</th></tr></thead>
        <tbody id="lowBody"><tr><td colspan="6" class="table-empty">Loading...</td></tr></tbody></table></div>
      </div>
    </section>
    <section class="section-card">
      <div class="section-head"><div><h2 class="section-title">Create reorder PO</h2><p class="section-sub">Uses the existing purchase-order service. No automatic submission.</p></div></div>
      <div class="section-body">
        <form id="reorderForm" class="stack" style="gap:14px;">
          <label class="field">Supplier<select id="rSupplierId" class="input" required><option value="">Loading suppliers...</option></select></label>
          <label class="field">Product<select id="rProductId" class="input" required><option value="">Loading products...</option></select></label>
          <label class="field">Quantity<input id="rQty" class="input" type="number" min="1" required></label>
          <label class="field">Unit cost cents (optional)<input id="rUnitCost" class="input" type="number" min="0" placeholder="Use product default"></label>
          <label class="field">Notes (optional)<textarea id="rNotes" class="input" maxlength="4000"></textarea></label>
          <div id="reorderMsg" class="notice" style="display:none;"></div>
          <div><button class="btn btn-primary" type="submit">Create purchase order</button></div>
        </form>
        <div id="createdPo" style="margin-top:16px;"></div>
      </div>
    </section>
  </div>
  <script>${baseJs}
  const params = new URLSearchParams(location.search);
  if (params.get('productId')) document.getElementById('rProductId').value = params.get('productId');
  if (params.get('qty')) document.getElementById('rQty').value = params.get('qty');
  if (params.get('supplierId')) document.getElementById('rSupplierId').value = params.get('supplierId');
  async function loadLow() {
    const body = document.getElementById('lowBody');
    try {
      const rows = await api('/api/app/reorder-suggestions');
      if (!rows.length) { body.innerHTML = '<tr><td colspan="6" class="table-empty">No low-stock products right now.</td></tr>'; return; }
      body.innerHTML = rows.map(r => '<tr><td style="font-weight:600;color:#24324a">'+esc(r.name)+'</td><td>'+esc(r.on_hand)+'</td><td>'+esc(r.reorder_point)+'</td><td>'+esc(r.on_order)+'</td><td>'+esc(r.suggested_qty)+'</td><td><button class="btn" type="button" data-pick="'+esc(r.product_id)+'" data-qty="'+esc(r.suggested_qty||1)+'" data-supplier="'+esc(r.supplier_id||'')+'">Prefill</button> '+(r.suggested_qty>0 && r.supplier_id ? '<button class="btn btn-primary" type="button" data-approve="1" data-product="'+esc(r.product_id)+'" data-qty="'+esc(r.suggested_qty)+'" data-supplier="'+esc(r.supplier_id)+'">Approve</button>' : '<button class="btn" type="button" data-dismiss="1">Dismiss</button>')+'</td></tr>').join('');
      body.querySelectorAll('[data-pick]').forEach(btn => btn.addEventListener('click', () => {
        document.getElementById('rProductId').value = btn.getAttribute('data-pick') || '';
        document.getElementById('rQty').value = btn.getAttribute('data-qty') || '1';
        const sid = btn.getAttribute('data-supplier') || '';
        if (sid) document.getElementById('rSupplierId').value = sid;
        showToast('Reorder form prefilled.');
      }));
      body.querySelectorAll('[data-approve]').forEach(btn => btn.addEventListener('click', async () => {
        if (!confirm('Approve this suggestion and create a DRAFT purchase order? Nothing is sent to the supplier.')) return;
        btn.disabled = true;
        try {
          const po = await api('/api/app/reorder', {method:'POST', body: JSON.stringify({ supplierId: btn.getAttribute('data-supplier'), items: [{ productId: btn.getAttribute('data-product'), quantity: Number(btn.getAttribute('data-qty')) }] })});
          document.getElementById('createdPo').innerHTML = '<div class="notice notice-ok" style="display:block;">Approved: draft purchase order <strong>'+esc(po.po_number)+'</strong>. <a href="/app/purchase-orders">Review it</a></div>';
          loadLow();
        } catch(err) { showMsg(document.getElementById('pageMsg'), err.message, false); btn.disabled = false; }
      }));
      body.querySelectorAll('[data-dismiss]').forEach(btn => btn.addEventListener('click', () => { const tr = btn.closest('tr'); if (tr) tr.remove(); }));
    } catch(e) { body.innerHTML = '<tr><td colspan="6" class="table-empty">Could not load reorder suggestions.</td></tr>'; }
  }
  document.getElementById('reorderForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('reorderMsg'); msg.style.display='none';
    const unitCostRaw = document.getElementById('rUnitCost').value;
    const payload = { supplierId: document.getElementById('rSupplierId').value.trim(), items: [{ productId: document.getElementById('rProductId').value.trim(), quantity: Number(document.getElementById('rQty').value), ...(unitCostRaw !== '' ? {unitCostCents:Number(unitCostRaw)} : {}) }], notes: document.getElementById('rNotes').value.trim() || undefined };
    try {
      const po = await api('/api/app/reorder', {method:'POST', body: JSON.stringify(payload)});
      showToast('Purchase order created.');
      document.getElementById('createdPo').innerHTML = '<div class="notice notice-ok" style="display:block;">Created purchase order <strong>'+esc(po.po_number)+'</strong> (status: '+esc(po.status||'draft')+'). <a href="/app/purchase-orders">View purchase orders</a></div>';
      loadLow();
    } catch(err) { showMsg(msg, err.message, false); }
  });
  loadLow();
  loadSupplierOptions('rSupplierId', params.get('supplierId') || '');
  loadProductOptions('rProductId', params.get('productId') || '');
  </script>`;
}
