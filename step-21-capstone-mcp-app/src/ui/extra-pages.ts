function esc(s: unknown): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function pageHeader(eyebrow: string, title: string, desc: string, actions = ""): string {
  return `<div class="page-header"><div class="page-header-main"><div class="page-eyebrow">${esc(eyebrow)}</div><h1 class="page-title">${esc(title)}</h1><p class="page-description">${desc}</p></div>${actions ? `<div class="page-actions">${actions}</div>` : ""}</div>`;
}
const base = `
async function api(path, opts={}) { const res = await fetch(path, { headers: { 'content-type': 'application/json', ...(opts.headers||{}) }, ...opts }); const text = await res.text(); let data; try { data = JSON.parse(text); } catch { data = { ok:false, error:{message:text||'Request failed'} }; } if (!res.ok || data.ok === false) throw new Error(data?.error?.message || 'Request failed'); return data.data; }
function esc(s){ return String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
function money(c){ const n=Number(c); return Number.isFinite(n)? (n/100).toFixed(2):'-'; }
function showMsg(el,text,ok){ el.textContent=text; el.className = ok?'notice notice-ok':'notice notice-error'; el.style.display='block'; }
`;

export function renderAnalyticsPage(): string {
  return `${pageHeader("Overview", "Analytics", "Real inventory and sales analytics from your workspace data. No demo/fake metrics.", "")}
  <div class="content-grid">
    <section class="section-card"><div class="section-head"><div><h2 class="section-title">Inventory summary</h2><p class="section-sub">Live counts from your organization.</p></div></div>
      <div class="section-body"><div class="kpi-grid" id="kpis"><div class="kpi-card"><div class="kpi-label">Products</div><div class="kpi-value" id="kProducts">—</div></div><div class="kpi-card"><div class="kpi-label">Low stock</div><div class="kpi-value" id="kLow">—</div></div><div class="kpi-card"><div class="kpi-label">Open POs</div><div class="kpi-value" id="kPOs">—</div></div><div class="kpi-card"><div class="kpi-label">Sales orders</div><div class="kpi-value" id="kSO">—</div></div></div></div></section>
    <section class="section-card"><div class="section-head"><div><h2 class="section-title">Stock movement (recent)</h2><p class="section-sub">Recent movement quantities by type (from recorded movements).</p></div></div>
      <div class="section-body"><div id="chart" class="empty-state" style="min-height:180px;">Loading...</div></div></section>
  </div>
  <section class="section-card" style="margin-top:18px;"><div class="section-head"><div><h2 class="section-title">Notes</h2></div></div><div class="section-body"><p class="muted" style="margin:0;line-height:1.7;">Charts are based on real records in this workspace (inventory movements and sales/purchase order counts). No fake revenue or demo numbers.</p></div></section>
  <script>${base}
  async function load(){
    try {
      const [products, low, pos, sos, moves] = await Promise.all([
        api('/api/app/products?active=true'), api('/api/app/low-stock'), api('/api/app/purchase-orders'), api('/api/app/sales-orders'), api('/api/app/stock-movements?limit=50')
      ]);
      document.getElementById('kProducts').textContent = products.length;
      document.getElementById('kLow').textContent = low.length;
      document.getElementById('kPOs').textContent = pos.filter(p=>!['received','cancelled'].includes(String(p.status))).length;
      document.getElementById('kSO').textContent = sos.length;
      const byType = {};
      for (const m of moves) { const t = String(m.movement_type||'unknown'); byType[t] = (byType[t]||0) + Math.abs(Number(m.quantity)||0); }
      const entries = Object.entries(byType);
      if (!entries.length) { document.getElementById('chart').innerHTML = '<div class="muted">No stock movements recorded yet.</div>'; return; }
      const max = Math.max(...entries.map(e=>e[1]), 1);
      document.getElementById('chart').innerHTML = '<div style="display:flex;align-items:end;gap:18px;height:180px;padding:10px 0;">' + entries.map(([k,v]) => '<div style="flex:1;min-width:60px;text-align:center;"><div style="height:'+Math.max(6, Math.round((v/max)*140))+'px;background:#4f6ef7;border-radius:8px 8px 0 0;"></div><div style="margin-top:8px;font-size:12px;color:#5d6b7c;font-weight:600">'+esc(k)+'</div><div style="font-size:12px;color:#24324a">'+v+'</div></div>').join('') + '</div>';
    } catch(e) { document.getElementById('chart').innerHTML = '<div class="notice notice-error" style="display:block;">Could not load analytics: '+esc(e.message)+'</div>'; }
  } load();
  </script>`;
}

export function renderSalesPage(): string {
  return `${pageHeader("Sales", "Sales Overview", "Real totals from your customer orders and recorded payments. Order value is not collected money unless the order is paid.", "")}
  <div id="msg" class="notice" style="display:none;margin-bottom:16px;"></div>
  <section class="section-card" style="margin-bottom:18px;"><div class="section-head"><div><h2 class="section-title">Sales metrics</h2><p class="section-sub">Computed from this company's orders only.</p></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;"><input id="from" class="input" type="date" style="max-width:170px;"><input id="to" class="input" type="date" style="max-width:170px;"><button class="btn" id="apply" type="button">Apply</button></div></div>
  <div class="section-body"><div class="kpi-grid" id="kpis"><div class="kpi-card"><div class="kpi-label">Orders</div><div class="kpi-value" id="kOrders">-</div></div><div class="kpi-card"><div class="kpi-label">Order value</div><div class="kpi-value" id="kValue">-</div></div><div class="kpi-card"><div class="kpi-label">Collected (paid)</div><div class="kpi-value" id="kPaid">-</div></div><div class="kpi-card"><div class="kpi-label">Paid orders</div><div class="kpi-value" id="kPaidOrders">-</div></div></div>
    <div class="notice" style="display:block;margin-top:14px;background:#f8fafc;border:1px solid #e6eaf1;color:#55657a;">Collected means orders marked <strong>paid</strong> by a verified Stripe webhook. Without Stripe configured, payment collection is manual/not connected, so order value is not revenue.</div>
  </div></section>
  <div class="content-grid">
    <section class="section-card"><div class="section-head"><div><h2 class="section-title">By status</h2></div></div><div class="section-body"><div class="table-wrap"><table class="table"><thead><tr><th>Status</th><th>Orders</th><th>Value</th></tr></thead><tbody id="statusRows"><tr><td colspan="3" class="table-empty">Loading...</td></tr></tbody></table></div></div></section>
    <section class="section-card"><div class="section-head"><div><h2 class="section-title">Top products</h2></div></div><div class="section-body"><div class="table-wrap"><table class="table"><thead><tr><th>Product</th><th>Qty</th><th>Value</th></tr></thead><tbody id="productRows"><tr><td colspan="3" class="table-empty">Loading...</td></tr></tbody></table></div></div></section>
  </div>
  <section class="section-card" style="margin-top:18px;"><div class="section-head"><div><h2 class="section-title">Recent orders</h2></div><a class="btn" href="/app/orders">All customer orders</a></div><div class="section-body"><div class="table-wrap"><table class="table"><thead><tr><th>Order</th><th>Customer</th><th>Status</th><th>Payment</th><th>Total</th><th>Created</th></tr></thead><tbody id="recentRows"><tr><td colspan="6" class="table-empty">Loading...</td></tr></tbody></table></div></div></section>
  <section class="section-card" style="margin-top:18px;"><div class="section-head"><div><h2 class="section-title">Customers</h2><p class="section-sub">Customers belong to this workspace only.</p></div><input id="search" class="input" placeholder="Search name or email" style="max-width:260px;"></div><div class="section-body"><div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Created</th></tr></thead><tbody id="customerRows"><tr><td colspan="4" class="table-empty">Loading...</td></tr></tbody></table></div></div></section>
  <style>.input{height:38px;padding:8px 12px;border:1px solid #d7deea;border-radius:10px;background:#fff;font:inherit;font-size:14px;color:#1f2937;width:100%}</style>
  <script>${base}
  function badge(s){ const map={draft:'badge-neutral',confirmed:'badge-warn',processing:'badge-warn',ready_to_ship:'badge-warn',shipped:'badge-ok',delivered:'badge-ok',fulfilled:'badge-ok',cancelled:'badge-danger',paid:'badge-ok',unpaid:'badge-neutral',pending:'badge-warn',failed:'badge-danger'}; return '<span class="badge '+(map[s]||'badge-neutral')+'">'+esc(s)+'</span>'; }
  async function load(){
    try {
      const q=new URLSearchParams(); const f=document.getElementById('from').value; const t=document.getElementById('to').value; if(f) q.set('from',f); if(t) q.set('to',t);
      const d=await api('/api/app/sales-summary'+(q.toString()?'?'+q.toString():''));
      let orders=0, value=0; for(const row of d.totals){ orders+=Number(row.orders); value+=Number(row.value_cents); }
      document.getElementById('kOrders').textContent=orders;
      document.getElementById('kValue').textContent='$'+money(value);
      document.getElementById('kPaid').textContent='$'+money(d.payments?d.payments.paid_cents:0);
      document.getElementById('kPaidOrders').textContent=d.payments?d.payments.paid_orders:0;
      document.getElementById('statusRows').innerHTML=d.totals.length?d.totals.map(r=>'<tr><td>'+badge(r.status)+'</td><td>'+esc(r.orders)+'</td><td>$'+money(r.value_cents)+'</td></tr>').join(''):'<tr><td colspan="3" class="table-empty">No orders yet.</td></tr>';
      document.getElementById('productRows').innerHTML=d.byProduct.length?d.byProduct.map(r=>'<tr><td>'+esc(r.name||'-')+(r.sku?' ('+esc(r.sku)+')':'')+'</td><td>'+esc(r.quantity)+'</td><td>$'+money(r.value_cents)+'</td></tr>').join(''):'<tr><td colspan="3" class="table-empty">No items sold yet.</td></tr>';
      document.getElementById('recentRows').innerHTML=d.recent.length?d.recent.map(o=>'<tr><td><strong>'+esc(o.so_number)+'</strong></td><td>'+esc(o.customer_name||'-')+'</td><td>'+badge(o.status)+'</td><td>'+badge(o.payment_status)+'</td><td>$'+money(o.total_cents)+'</td><td>'+esc(String(o.created_at||'').slice(0,10))+'</td></tr>').join(''):'<tr><td colspan="6" class="table-empty">No orders yet.</td></tr>';
    } catch(e){ showMsg(document.getElementById('msg'), e.message, false); }
  }
  async function loadCustomers(){ const body=document.getElementById('customerRows'); try{ const s=document.getElementById('search').value.trim(); const data=await api('/api/app/customers'+(s?'?search='+encodeURIComponent(s):'')); body.innerHTML=data.length?data.map(c=>'<tr><td><strong>'+esc(c.name)+'</strong></td><td>'+esc(c.email||'-')+'</td><td>'+esc(c.phone||'-')+'</td><td>'+esc(String(c.created_at||'').slice(0,10))+'</td></tr>').join(''):'<tr><td colspan="4" class="table-empty">No customers yet. Create one from a customer order.</td></tr>'; }catch(e){ body.innerHTML='<tr><td colspan="4" class="table-empty">Could not load customers.</td></tr>'; } }
  document.getElementById('apply').addEventListener('click', load);
  document.getElementById('search').addEventListener('input', ()=>{ clearTimeout(window.__st); window.__st=setTimeout(loadCustomers,250); });
  load(); loadCustomers();
  </script>`;
}

export function renderOrdersPage(): string {
  return `${pageHeader("Sales", "Customer Orders", "Create, track and ship customer orders. Manual (non-inventory) items are allowed. Shipping inventory items deducts stock in a transaction.", `<button class="btn btn-primary" id="newSoBtn" type="button">New customer order</button>`)}
  <div id="msg" class="notice" style="display:none;margin-bottom:16px;"></div>
  <section class="section-card"><div class="section-head"><div><h2 class="section-title">Customer orders</h2><p class="section-sub">Draft → Confirmed → Processing → Ready to ship → Shipped → Delivered. Confirm reserves stock; shipping deducts it. Manual items never touch stock.</p></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
      <input id="orderSearch" class="input" placeholder="Search order or customer" style="max-width:220px;">
      <select id="statusFilter" class="input" style="max-width:190px;"><option value="">All statuses</option><option value="draft">Draft</option><option value="confirmed">Confirmed</option><option value="processing">Processing</option><option value="ready_to_ship">Ready to ship</option><option value="shipped">Shipped</option><option value="delivered">Delivered</option><option value="cancelled">Cancelled</option></select>
    </div></div>
  <div class="section-body"><div class="table-wrap"><table class="table"><thead><tr><th>Order</th><th>Customer</th><th>Status</th><th>Payment</th><th>Items</th><th>Total</th><th>Created</th><th>Actions</th></tr></thead><tbody id="rows"><tr><td colspan="8" class="table-empty">Loading...</td></tr></tbody></table></div></div></section>

  <dialog id="dlg" class="modal"><form id="form" method="dialog" class="modal-card" style="max-width:980px;">
    <div class="modal-head"><h2>New customer order</h2><button type="button" class="icon-btn" id="closeDlg" aria-label="Close">×</button></div>
    <div class="modal-body">
      <div class="grid-form">
        <label>Existing customer (optional)<select id="customerId" class="input"><option value="">New / walk-in customer</option></select></label>
        <label>Customer name<input id="custName" class="input" maxlength="200" placeholder="Required if no existing customer"></label>
        <label>Email (optional)<input id="custEmail" class="input" type="email" maxlength="200"></label>
        <label>Phone (optional)<input id="custPhone" class="input" maxlength="60"></label>
        <label>Delivery address (optional)<input id="shipTo" class="input" maxlength="500"></label>
        <label>Order number (optional)<input id="soNumber" class="input" maxlength="80" placeholder="Auto"></label>
        <label>Discount (cents, optional)<input id="discount" class="input" type="number" min="0" value="0"></label>
        <label>Tax (cents, optional)<input id="tax" class="input" type="number" min="0" value="0"></label>
        <label style="grid-column:1/-1;">Notes<input id="notes" class="input" maxlength="2000"></label>
      </div>
      <div style="margin-top:14px;"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;"><strong>Items</strong><button type="button" class="btn" id="addItem">Add item</button></div>
      <div class="table-wrap"><table class="table"><thead><tr><th style="min-width:260px;">Item</th><th>Qty</th><th>Unit price (cents)</th><th></th></tr></thead><tbody id="items"></tbody></table></div></div>
      <div id="formMsg" class="notice" style="display:none;margin-top:12px;"></div>
    </div>
    <div class="modal-foot"><button type="button" class="btn" id="cancel">Cancel</button><button type="submit" class="btn btn-primary" id="saveSo">Create order</button></div>
  </form></dialog>

  <dialog id="detailDlg" class="modal"><div class="modal-card" style="max-width:860px;"><div class="modal-head"><h2>Order details</h2><button type="button" class="icon-btn" id="closeDetail" aria-label="Close">×</button></div><div class="modal-body" id="detailBody"></div></div></dialog>

  <style>.input{height:38px;padding:8px 12px;border:1px solid #d7deea;border-radius:10px;background:#fff;font:inherit;font-size:14px;color:#1f2937;width:100%}.modal{border:0;padding:0;background:transparent;max-width:1000px;width:calc(100% - 24px)}.modal::backdrop{background:rgba(15,23,42,.35)}.modal-card{background:#fff;border:1px solid #e6eaf1;border-radius:16px;box-shadow:0 20px 40px rgba(16,24,40,.18);overflow:hidden}.modal-head{display:flex;justify-content:space-between;align-items:center;padding:18px 20px;border-bottom:1px solid #edf0f5}.modal-head h2{margin:0;font-size:20px}.modal-body{padding:20px;max-height:70vh;overflow:auto}.modal-foot{display:flex;justify-content:flex-end;gap:10px;padding:16px 20px;border-top:1px solid #edf0f5;background:#fbfcfe}.grid-form{display:grid;grid-template-columns:1fr 1fr;gap:14px}.grid-form label{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:#425166}.item-fields{display:flex;flex-direction:column;gap:6px}.notice-error{background:#fef2f3;border:1px solid #f4c7cd;color:#b13a48}.notice-ok{background:#ecf9f2;border:1px solid #cfe8d8;color:#1f7a55}@media(max-width:700px){.grid-form{grid-template-columns:1fr}}</style>
  <script>${base}
  const rows=document.getElementById('rows'); const msg=document.getElementById('msg'); const dlg=document.getElementById('dlg'); let products=[];
  function statusBadge(s){ const map={draft:'badge-neutral',confirmed:'badge-warn',processing:'badge-warn',ready_to_ship:'badge-warn',shipped:'badge-ok',delivered:'badge-ok',fulfilled:'badge-ok',cancelled:'badge-danger'}; return '<span class="badge '+(map[s]||'badge-neutral')+'">'+esc(s)+'</span>'; }
  function payBadge(s){ const map={unpaid:'badge-neutral',pending:'badge-warn',paid:'badge-ok',failed:'badge-danger',refunded:'badge-neutral'}; return '<span class="badge '+(map[s]||'badge-neutral')+'">'+esc(s||'unpaid')+'</span>'; }
  const NEXT={draft:[['Confirm','confirmed',1],['Cancel','cancelled',0]],confirmed:[['Process','processing',0],['Ship','shipped',1],['Cancel','cancelled',0]],processing:[['Ready to ship','ready_to_ship',0],['Ship','shipped',1],['Cancel','cancelled',0]],ready_to_ship:[['Ship','shipped',1],['Cancel','cancelled',0]],shipped:[['Deliver','delivered',1]],fulfilled:[['Deliver','delivered',1]]};
  function actionButtons(o){ const list=NEXT[o.status]||[]; let html=list.map(a=>'<button class="btn '+(a[2]?'btn-primary':'')+'" data-action="status" data-id="'+esc(o.so_id)+'" data-next="'+a[1]+'">'+a[0]+'</button>').join(' '); html += ' <button class="btn" data-action="view" data-id="'+esc(o.so_id)+'">View</button>'; if(o.status==='draft') html += ' <button class="btn" data-action="edit" data-id="'+esc(o.so_id)+'">Edit</button>'; if(o.payment_status!=='paid' && (o.status==='confirmed'||o.status==='shipped')) html += ' <button class="btn" data-action="pay" data-id="'+esc(o.so_id)+'">Collect payment</button>'; return html; }
  function itemRow(it){ it=it||{}; const manual=it.is_catalog_item===false; const opts=products.map(p=>'<option value="'+esc(p.product_id)+'"'+(it.product_id===p.product_id?' selected':'')+'>'+esc(p.name)+' ('+esc(p.sku)+')</option>').join(''); return '<tr><td><div class="item-fields"><select class="input item-mode"><option value="catalog"'+(manual?'':' selected')+'>Catalog product</option><option value="manual"'+(manual?' selected':'')+'>Manual item</option></select><select class="input item-product" style="'+(manual?'display:none':'')+'">'+opts+'</select><input class="input item-name" placeholder="Item name" value="'+esc(it.item_name||'')+'" style="'+(manual?'':'display:none')+'"><input class="input item-sku" placeholder="SKU (optional)" value="'+esc(it.sku||'')+'" style="'+(manual?'':'display:none')+'"></div></td><td><input class="input item-qty" type="number" min="1" value="'+(it.quantity||1)+'"></td><td><input class="input item-price" type="number" min="0" value="'+(it.unit_price_cents??0)+'"></td><td><button type="button" class="btn" data-remove>Remove</button></td></tr>'; }
  async function loadRefs(){ products = await api('/api/app/products?active=true'); const cs = await api('/api/app/customers'); document.getElementById('customerId').innerHTML='<option value="">New / walk-in customer</option>'+cs.map(c=>'<option value="'+esc(c.customer_id)+'">'+esc(c.name)+'</option>').join(''); }
  async function load(){ rows.innerHTML='<tr><td colspan="8" class="table-empty">Loading...</td></tr>'; try{ const q=new URLSearchParams(); const st=document.getElementById('statusFilter').value; if(st) q.set('status',st); const search=document.getElementById('orderSearch').value.trim(); if(search) q.set('search',search); const data=await api('/api/app/sales-orders'+(q.toString()?'?'+q.toString():'')); if(!data.length){ rows.innerHTML='<tr><td colspan="8" class="table-empty">No customer orders yet. Create one to get started.</td></tr>'; return; } rows.innerHTML=data.map(o=>'<tr><td><strong>'+esc(o.so_number)+'</strong></td><td>'+esc(o.customer_name||'-')+'</td><td>'+statusBadge(o.status)+'</td><td>'+payBadge(o.payment_status)+'</td><td>'+esc(o.item_count)+'</td><td>$'+money(o.total_cents)+'</td><td>'+esc(String(o.created_at||'').slice(0,10))+'</td><td style="display:flex;gap:6px;flex-wrap:wrap;">'+actionButtons(o)+'</td></tr>').join(''); } catch(e){ rows.innerHTML='<tr><td colspan="8" class="table-empty">Could not load customer orders.</td></tr>'; showMsg(msg,e.message,false); } }
  function renderDetail(o){
    const items=(o.items||[]).map(it=>'<tr><td>'+esc(it.item_name||it.product_name||'-')+'</td><td>'+esc(it.sku||it.product_sku||'-')+'</td><td>'+esc(it.is_catalog_item?'Inventory':'Manual')+'</td><td>'+esc(it.quantity)+'</td><td>$'+money(it.unit_price_cents)+'</td><td>$'+money(it.line_total_cents)+'</td></tr>').join('');
    const hist=(o.history||[]).map(h=>'<tr><td>'+esc(h.from_status||'-')+' → '+esc(h.to_status)+'</td><td>'+esc(h.note||'')+'</td><td>'+esc(String(h.created_at||'').slice(0,19).replace('T',' '))+'</td></tr>').join('');
    const mv=(o.stockMovements||[]).map(m=>'<tr><td>'+esc(m.movement_type)+'</td><td>'+esc(m.quantity)+'</td><td>'+esc(String(m.occurred_at||'').slice(0,10))+'</td></tr>').join('');
    document.getElementById('detailBody').innerHTML = '<div class="grid-form"><div class="field"><span class="muted">Order</span><div>'+esc(o.so_number)+'</div></div><div class="field"><span class="muted">Customer</span><div>'+esc(o.customer_name||'-')+'</div></div><div class="field"><span class="muted">Status</span><div>'+statusBadge(o.status)+'</div></div><div class="field"><span class="muted">Total</span><div>$'+money(o.total_cents)+'</div></div></div>'
      + '<h3 style="margin:18px 0 8px;">Items</h3><div class="table-wrap"><table class="table"><thead><tr><th>Item</th><th>SKU</th><th>Type</th><th>Qty</th><th>Price</th><th>Line</th></tr></thead><tbody>'+(items||'<tr><td colspan="6" class="table-empty">None</td></tr>')+'</tbody></table></div>'
      + '<h3 style="margin:18px 0 8px;">Status history</h3><div class="table-wrap"><table class="table"><thead><tr><th>Change</th><th>Note</th><th>When</th></tr></thead><tbody>'+(hist||'<tr><td colspan="3" class="table-empty">None</td></tr>')+'</tbody></table></div>'
      + '<h3 style="margin:18px 0 8px;">Stock movements</h3><div class="table-wrap"><table class="table"><thead><tr><th>Type</th><th>Qty</th><th>When</th></tr></thead><tbody>'+(mv||'<tr><td colspan="3" class="table-empty">None</td></tr>')+'</tbody></table></div>';
  }
  let editingId=null;
  function openEdit(o){
    editingId=o.so_id;
    document.getElementById('form').reset();
    document.getElementById('customerId').value=o.customer_id||'';
    document.getElementById('custName').value=o.customer_name||'';
    document.getElementById('custEmail').value=o.contact_email||o.customer_email||'';
    document.getElementById('custPhone').value=o.contact_phone||o.customer_phone||'';
    document.getElementById('shipTo').value=o.ship_to||'';
    document.getElementById('soNumber').value=o.so_number||'';
    document.getElementById('notes').value=o.notes||'';
    document.getElementById('discount').value=o.discount_cents||0;
    document.getElementById('tax').value=o.tax_cents||0;
    document.getElementById('items').innerHTML=(o.items||[]).map(it=>itemRow(it)).join('')||itemRow();
    document.getElementById('formMsg').style.display='none';
    dlg.showModal();
  }
  document.getElementById('newSoBtn').addEventListener('click', async ()=>{ try{ await loadRefs(); }catch(e){ showMsg(msg,e.message,false); return; } editingId=null; document.getElementById('form').reset(); document.getElementById('items').innerHTML=itemRow(); document.getElementById('formMsg').style.display='none'; dlg.showModal(); });
  document.getElementById('addItem').addEventListener('click', ()=>{ document.getElementById('items').insertAdjacentHTML('beforeend', itemRow()); });
  document.getElementById('items').addEventListener('change', (e)=>{ if(!e.target.classList.contains('item-mode')) return; const tr=e.target.closest('tr'); const manual=e.target.value==='manual'; tr.querySelector('.item-product').style.display=manual?'none':''; tr.querySelector('.item-name').style.display=manual?'':'none'; tr.querySelector('.item-sku').style.display=manual?'':'none'; });
  document.getElementById('items').addEventListener('click', (e)=>{ if(e.target.matches('[data-remove]')) e.target.closest('tr').remove(); });
  document.getElementById('closeDlg').addEventListener('click', ()=>dlg.close());
  document.getElementById('cancel').addEventListener('click', ()=>dlg.close());
  document.getElementById('closeDetail').addEventListener('click', ()=>document.getElementById('detailDlg').close());
  document.getElementById('form').addEventListener('submit', async (e)=>{ e.preventDefault(); const fm=document.getElementById('formMsg'); const save=document.getElementById('saveSo'); save.disabled=true; try{ const items=[...document.querySelectorAll('#items tr')].map(tr=>{ const mode=tr.querySelector('.item-mode').value; const qty=Number(tr.querySelector('.item-qty').value); const price=Number(tr.querySelector('.item-price').value); if(mode==='manual'){ const name=tr.querySelector('.item-name').value.trim(); if(!name) throw new Error('Enter a name for every manual item.'); return { name, sku: tr.querySelector('.item-sku').value.trim()||undefined, quantity:qty, unitPriceCents:price }; } const pid=tr.querySelector('.item-product').value; if(!pid) throw new Error('Choose a product or switch the row to manual.'); return { productId:pid, quantity:qty, unitPriceCents:price }; }); if(!items.length) throw new Error('Add at least one item.'); const payload={ customerId: document.getElementById('customerId').value||undefined, customerName: document.getElementById('custName').value.trim()||undefined, customerEmail: document.getElementById('custEmail').value.trim()||undefined, customerPhone: document.getElementById('custPhone').value.trim()||undefined, shipTo: document.getElementById('shipTo').value.trim()||undefined, soNumber: document.getElementById('soNumber').value.trim()||undefined, notes: document.getElementById('notes').value.trim()||undefined, discountCents: Number(document.getElementById('discount').value||0), taxCents: Number(document.getElementById('tax').value||0), items }; const wasEdit=Boolean(editingId); await api(editingId?'/api/app/sales-orders/'+editingId:'/api/app/sales-orders',{method:editingId?'PATCH':'POST',body:JSON.stringify(payload)}); editingId=null; dlg.close(); showMsg(msg,wasEdit?'Customer order updated.':'Customer order created.',true); load(); } catch(err){ showMsg(fm, err.message, false); } finally { save.disabled=false; } });
  rows.addEventListener('click', async (e)=>{ const btn=e.target.closest('[data-action]'); if(!btn) return; const action=btn.getAttribute('data-action'); const id=btn.getAttribute('data-id');
    if(action==='view'){ try{ renderDetail(await api('/api/app/sales-orders/'+id)); document.getElementById('detailDlg').showModal(); }catch(err){ showMsg(msg,err.message,false); } return; }
    if(action==='edit'){ try{ await loadRefs(); openEdit(await api('/api/app/sales-orders/'+id)); }catch(err){ showMsg(msg,err.message,false); } return; }
    if(action==='pay'){ if(!confirm('Create a secure Stripe payment link for this order?')) return; btn.disabled=true; try{ const res=await api('/api/app/sales-orders/'+id+'/pay',{method:'POST',body:'{}'}); if(res&&res.url) location.href=res.url; }catch(err){ showMsg(msg,err.message,false); btn.disabled=false; } return; }
    const next=btn.getAttribute('data-next'); const label = next==='shipped' ? 'Ship this order? Inventory items will be deducted from stock.' : next==='cancelled' ? 'Cancel this order? Any reserved stock will be released.' : next==='confirmed' ? 'Confirm this order? Available stock will be reserved.' : 'Change order status to '+next+'?'; if(!confirm(label)) return; btn.disabled=true; try{ await api('/api/app/sales-orders/'+id+'/status',{method:'POST',body:JSON.stringify({status:next})}); showMsg(msg,'Order updated.',true); load(); }catch(err){ showMsg(msg,err.message,false); btn.disabled=false; } });
  document.getElementById('statusFilter').addEventListener('change', load);
  document.getElementById('orderSearch').addEventListener('input', ()=>{ clearTimeout(window.__ot); window.__ot=setTimeout(load,250); });
  const params=new URLSearchParams(location.search); if(params.get('payment')==='success') showMsg(msg,'Payment completed; the order shows Paid after the Stripe webhook confirms it.',true); if(params.get('payment')==='cancel') showMsg(msg,'Payment canceled.',true);
  load();
  </script>`;
}

export function renderMcpToolsPage(origin: string): string {
  const tools = ['list_products','get_product','create_product','update_product','list_suppliers','get_supplier','create_supplier','update_supplier','list_stock_levels','get_low_stock_products','record_stock_movement','list_stock_movements','list_purchase_orders','get_purchase_order','create_purchase_order','update_purchase_order','receive_purchase_order','show_products','show_stock_levels','show_reorder_form','show_purchase_order','inventory_dashboard','list_my_companies','get_company_settings','update_company_settings','update_company_playbook','invite_member','remove_member','get_my_plan','upgrade_plan','add_to_draft','view_draft','clear_draft','list_customer_orders','get_customer_order','create_customer_order','update_customer_order','update_customer_order_status'];
  const mcpUrl = `${origin.replace(/\/+$/, "")}/mcp`;
  return `${pageHeader("AI & MCP", "MCP Tools", "Connect Stockroom to Claude (or any MCP host) and use the registered inventory tools.", "")}
  <section class="section-card" style="margin-bottom:18px;"><div class="section-head"><div><h2 class="section-title">Connect in Claude</h2><p class="section-sub">Add Stockroom as a custom connector, then sign in when prompted.</p></div></div>
  <div class="section-body">
    <div class="field" style="margin-bottom:14px;"><span class="muted">MCP server URL</span>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:6px;">
        <code id="mcpUrl" style="padding:10px 12px;background:#f8fafc;border:1px solid #e6eaf1;border-radius:10px;word-break:break-all;">${esc(mcpUrl)}</code>
        <button class="btn" type="button" id="copyMcpUrl">Copy link</button>
      </div>
    </div>
    <ol style="margin:0 0 12px;padding-left:20px;line-height:1.9;color:#425166;">
      <li>Open <strong>Claude</strong> → <strong>Settings</strong> → <strong>Connectors</strong> → <strong>Add custom connector</strong>.</li>
      <li>Name it <strong>Stockroom</strong> and paste the MCP server URL above.</li>
      <li>Click <strong>Connect</strong>. Claude opens the Stockroom sign-in page: sign in with your workspace account and approve access.</li>
      <li>Start a chat in Claude and ask for something like “show my products” or “what is low stock?”.</li>
    </ol>
    <div class="notice" style="display:block;background:#f8fafc;border:1px solid #e6eaf1;color:#55657a;">
      <strong>ChatGPT:</strong> add the same URL as a custom MCP server in ChatGPT Connectors (developer mode) when available.
      <br><strong>Auth:</strong> Better Auth MCP/OAuth flow. Every tool call is authenticated, tenant-scoped and role-checked; mutations require explicit intent/confirmation.
    </div>
  </div></section>
  <section class="section-card"><div class="section-head"><div><h2 class="section-title">Registered tools</h2><p class="section-sub">Tools exposed on /mcp by this deployment.</p></div></div>
  <div class="section-body">
    <div class="table-wrap"><table class="table"><thead><tr><th>Tool / Widget tool</th><th>Status</th></tr></thead><tbody>${tools.map(t=>`<tr><td><code>${esc(t)}</code></td><td><span class="badge badge-ok">Registered (local)</span></td></tr>`).join('')}</tbody></table></div>
  </div></section>
  <script>
  (() => { const b = document.getElementById('copyMcpUrl'); if (!b) return; b.addEventListener('click', async () => { const text = document.getElementById('mcpUrl')?.textContent || ''; try { await navigator.clipboard.writeText(text); b.textContent = 'Copied!'; setTimeout(() => { b.textContent = 'Copy link'; }, 1800); } catch { window.prompt('Copy the MCP URL:', text); } }); })();
  </script>`;
}

export function renderTeamPage(orgName: string, role: string, email: string): string {
  const canManage = ["owner", "admin"].includes(String(role).split(",").map((r) => r.trim().toLowerCase()).join(",")) || String(role).toLowerCase().split(",").map((r) => r.trim()).includes("admin") || String(role).toLowerCase().split(",").map((r) => r.trim()).includes("owner");
  return `${pageHeader("Workspace", "Team & Administration", "Members of this organization. Invitations are handled by Better Auth.", "")}
  <div id="msg" class="notice" style="display:none;margin-bottom:16px;"></div>
  <section class="section-card" style="margin-bottom:18px;"><div class="section-head"><div><h2 class="section-title">Members</h2><p class="section-sub">Organization: ${esc(orgName)} · Your role: ${esc(role)}</p></div></div>
  <div class="section-body"><div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Joined</th><th>Action</th></tr></thead><tbody id="memberRows"><tr><td colspan="5" class="table-empty">Loading...</td></tr></tbody></table></div></div></section>
  <section class="section-card" id="inviteCard" ${canManage ? "" : 'style="display:none"'}>
    <div class="section-head"><div><h2 class="section-title">Invite a member</h2><p class="section-sub">The invited person joins when they sign up with this email.</p></div></div>
    <div class="section-body"><form id="inviteForm" style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;">
      <label class="field" style="flex:1;min-width:220px;">Email<input id="inviteEmail" class="input" type="email" required></label>
      <label class="field">Role<select id="inviteRole" class="input"><option value="member">Member</option><option value="admin">Admin</option></select></label>
      <button class="btn btn-primary" type="submit">Create invitation</button>
    </form></div>
  </section>
  <style>.input{height:38px;padding:8px 12px;border:1px solid #d7deea;border-radius:10px;background:#fff;font:inherit;font-size:14px;color:#1f2937;width:100%}.field{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:#425166}</style>
  <script>${base}
  const msg=document.getElementById('msg'); const me=${JSON.stringify(email)}; const canManage=${canManage ? "true" : "false"};
  function badge(r){ return '<span class="badge badge-neutral">'+esc(r)+'</span>'; }
  async function load(){ const body=document.getElementById('memberRows'); try{ const rows=await api('/api/app/team'); body.innerHTML=rows.map(m=>'<tr><td><strong>'+esc(m.name||'-')+'</strong></td><td>'+esc(m.email)+'</td><td>'+badge(m.role)+'</td><td>'+esc(String(m.createdAt||'').slice(0,10))+'</td><td>'+(canManage && m.email!==me ? '<button class="btn" data-remove="'+esc(m.userId)+'" data-email="'+esc(m.email)+'">Remove</button>' : (m.email===me?'<span class="muted">You</span>':'-'))+'</td></tr>').join('') || '<tr><td colspan="5" class="table-empty">No members.</td></tr>'; }catch(e){ body.innerHTML='<tr><td colspan="5" class="table-empty">Could not load members.</td></tr>'; showMsg(msg,e.message,false);} }
  document.getElementById('memberRows').addEventListener('click', async (e)=>{ const b=e.target.closest('[data-remove]'); if(!b) return; if(!confirm('Remove '+b.getAttribute('data-email')+' from this workspace?')) return; b.disabled=true; try{ await api('/api/app/team/members/'+encodeURIComponent(b.getAttribute('data-remove')),{method:'DELETE'}); showMsg(msg,'Member removed.',true); load(); }catch(err){ showMsg(msg,err.message,false); b.disabled=false; } });
  const form=document.getElementById('inviteForm'); if(form) form.addEventListener('submit', async (e)=>{ e.preventDefault(); const btn=form.querySelector('button'); btn.disabled=true; try{ await api('/api/app/team/invite',{method:'POST',body:JSON.stringify({email:document.getElementById('inviteEmail').value.trim(),role:document.getElementById('inviteRole').value})}); form.reset(); showMsg(msg,'Invitation created.',true); }catch(err){ showMsg(msg,err.message,false); } finally{ btn.disabled=false; } });
  load();
  </script>`;
}

export function renderSettingsPage(orgName: string, orgId: string): string {
  return `${pageHeader("Workspace", "Settings", "Workspace settings for this organization.", "")}
  <section class="section-card"><div class="section-body">
    <div class="grid-form">
      <div class="field"><span class="muted">Workspace name</span><div>${esc(orgName)}</div></div>
      <div class="field"><span class="muted">Organization ID</span><div><code>${esc(orgId)}</code></div></div>
      <div class="field"><span class="muted">Billing</span><div>Not enabled (deferred by owner). No fake plan/pricing shown.</div></div>
      <div class="field"><span class="muted">Database runtime role</span><div>Must be NO-BYPASSRLS least-privilege (enforced by <code>REQUIRE_SAFE_DB_ROLE=true</code>).</div></div>
    </div>
  </div></section>`;
}

export function renderAiAssistantPage(): string {
  return `${pageHeader("AI & MCP", "AI Assistant", "Ask about your products, stock, orders, suppliers and purchase orders. Answers are generated from your company's real data by the configured AI provider.", "")}
  <div id="status" class="notice" style="display:block;margin-bottom:16px;background:#f8fafc;border:1px solid #e6eaf1;color:#55657a;">Checking AI provider configuration...</div>
  <section class="section-card"><div class="section-head"><div><h2 class="section-title">Assistant</h2><p class="section-sub">Read-only: it answers questions and never changes your data.</p></div></div>
  <div class="section-body">
    <div id="chat" style="border:1px solid #e6eaf1;border-radius:12px;padding:14px;min-height:280px;max-height:52vh;overflow:auto;background:#fbfcfe;margin-bottom:12px;">
      <div class="chat-msg bot" style="margin:8px 0;padding:10px 12px;background:#fff;border:1px solid #e6eaf1;border-radius:12px;max-width:85%;line-height:1.55;font-size:14px;">Hi! Ask me about your stock, products, customer orders, suppliers or purchase orders.</div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
      <button class="btn" type="button" data-q="How many products do we have and which ones are low in stock?">Low stock</button>
      <button class="btn" type="button" data-q="Which customer orders are still pending?">Pending orders</button>
      <button class="btn" type="button" data-q="Which purchase orders are waiting for receiving?">POs to receive</button>
      <button class="btn" type="button" data-q="What stock movements happened recently?">Recent movements</button>
      <button class="btn" type="button" data-q="What should we reorder?">What to reorder</button>
    </div>
    <form id="chatForm" style="display:flex;gap:10px;">
      <input id="q" class="input" placeholder="Ask about your workspace..." style="flex:1;height:40px;padding:8px 12px;border:1px solid #d7deea;border-radius:10px;" autocomplete="off" aria-label="Ask the assistant">
      <button class="btn btn-primary" type="submit" id="send">Send</button>
    </form>
  </div></section>
  <script>${base}
  const chat=document.getElementById('chat'); const form=document.getElementById('chatForm'); const q=document.getElementById('q'); const send=document.getElementById('send');
  const history=[];
  function add(who,text){ const d=document.createElement('div'); d.style.margin='8px 0'; d.style.padding='10px 12px'; d.style.borderRadius='12px'; d.style.maxWidth='85%'; d.style.lineHeight='1.55'; d.style.fontSize='14px'; d.style.whiteSpace='pre-wrap'; d.style.wordBreak='break-word'; if(who==='user'){ d.style.marginLeft='auto'; d.style.background='#4f6ef7'; d.style.color='#fff'; } else { d.style.background='#fff'; d.style.border='1px solid #e6eaf1'; d.style.color='#24324a'; } d.textContent=text; chat.appendChild(d); chat.scrollTop=chat.scrollHeight; }
  async function loadStatus(){ const el=document.getElementById('status'); try{ const s=await api('/api/app/assistant'); if(s.configured){ el.textContent='AI provider connected: '+s.provider+'. Answers are generated from your company data.'; el.style.background='#ecf9f2'; el.style.borderColor='#cfe8d8'; el.style.color='#1f7a55'; } else { el.innerHTML='<strong>No AI provider is configured.</strong> Add a Workers AI binding (AI) or an <code>OPENAI_API_KEY</code> server secret, then redeploy. The assistant will not pretend to be connected.'; el.style.background='#fff8eb'; el.style.borderColor='#f2dfb9'; el.style.color='#8a5a00'; } }catch(e){ el.textContent='Could not check AI configuration: '+e.message; } }
  async function ask(text){ if(!text) return; add('user',text); history.push({role:'user',content:text}); q.value=''; send.disabled=true; try{ const r=await api('/api/app/assistant',{method:'POST',body:JSON.stringify({messages:history})}); add('assistant', r.answer || 'No answer returned.'); history.push({role:'assistant',content:r.answer||''}); }catch(e){ add('assistant','Could not answer: '+e.message); } finally { send.disabled=false; q.focus(); } }
  form.addEventListener('submit',(e)=>{ e.preventDefault(); ask(q.value.trim()); });
  document.querySelectorAll('[data-q]').forEach(b=>b.addEventListener('click',()=>ask(b.getAttribute('data-q'))));
  loadStatus();
  </script>`;
}

const PLAN_ROWS: Array<{ id: string; label: string; price: number; limit: number; features: string[] }> = [
  { id: "free", label: "Free Beta", price: 0, limit: 200, features: ["Inventory workspace", "MCP tools with monthly usage limit", "Community support"] },
  { id: "starter", label: "Starter", price: 19, limit: 5000, features: ["Everything in Free Beta", "Higher monthly MCP usage", "Email support"] },
  { id: "growth", label: "Growth", price: 49, limit: 25000, features: ["Everything in Starter", "Higher monthly MCP usage", "Priority support"] },
  { id: "business", label: "Business", price: 99, limit: 100000, features: ["Everything in Growth", "Highest monthly MCP usage", "Priority support"] },
];

export function renderBillingPage(): string {
  const cards = PLAN_ROWS.map((p) => `<div class="plan-card" data-plan-card="${esc(p.id)}">
      <div class="plan-name">${esc(p.label)}</div>
      <div class="plan-price">$${p.price}<span>/mo</span></div>
      <div class="plan-limit">${p.limit.toLocaleString("en-US")} MCP tool calls / month</div>
      <ul class="plan-features">${p.features.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
      ${p.id === "free"
        ? `<button class="btn" type="button" disabled>Included</button>`
        : `<button class="btn" type="button" data-upgrade="${esc(p.id)}">Choose ${esc(p.label)}</button>`}
    </div>`).join("");
  return `${pageHeader("Workspace", "Billing", "Monthly subscription for your Stockroom workspace. Prices are set by the server; plan access changes only after Stripe confirms payment by verified webhook.", "")}
  <div id="msg" class="notice" style="display:none;margin-bottom:16px;"></div>
  <section class="section-card" style="margin-bottom:18px;"><div class="section-head"><div><h2 class="section-title">Current plan</h2><p class="section-sub">Effective access is based on your verified subscription status.</p></div></div>
  <div class="section-body">
    <div class="grid-form">
      <div class="field"><span class="muted">Plan</span><div id="curPlan">Loading…</div></div>
      <div class="field"><span class="muted">Price</span><div id="curPrice">Loading…</div></div>
      <div class="field"><span class="muted">Subscription status</span><div id="curStatus">Loading…</div></div>
      <div class="field"><span class="muted">Renews / period end</span><div id="curRenew">Loading…</div></div>
      <div class="field"><span class="muted">Monthly tool-call limit</span><div id="curLimit">Loading…</div></div>
      <div class="field"><span class="muted">Cancellation</span><div id="curCancel">Loading…</div></div>
    </div>
    <div style="margin-top:16px;display:flex;gap:10px;flex-wrap:wrap;">
      <button class="btn" type="button" id="portalBtn" style="display:none;">Manage subscription</button>
      <a class="btn" href="/app/settings">Workspace settings</a>
    </div>
    <div class="notice" style="display:block;margin-top:14px;background:#f8fafc;border:1px solid #e6eaf1;color:#55657a;">Subscriptions are monthly only. No annual billing. Card details are entered on Stripe's hosted Checkout or Customer Portal, never in Stockroom.</div>
  </div></section>
  <section class="section-card"><div class="section-head"><div><h2 class="section-title">Choose a plan</h2><p class="section-sub">Upgrades open Stripe Checkout. Downgrades and cancellation are handled in the Customer Portal.</p></div></div>
  <div class="section-body"><div class="plan-grid">${cards}</div></div></section>
  <style>
    .plan-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
    .plan-card{border:1px solid #e6eaf1;border-radius:14px;padding:16px;background:#fff;display:flex;flex-direction:column;gap:8px}
    .plan-card.is-current{border-color:#b9c7ff;box-shadow:0 0 0 1px #b9c7ff inset}
    .plan-name{font-weight:700;color:#24324a;font-size:15px}
    .plan-price{font-size:28px;font-weight:800;color:#182235}
    .plan-price span{font-size:13px;font-weight:600;color:#8a94a6}
    .plan-limit{font-size:12px;color:#667085}
    .plan-features{margin:6px 0 12px;padding-left:18px;color:#425166;font-size:13px;line-height:1.7;flex:1}
    @media (max-width:900px){.plan-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
    @media (max-width:560px){.plan-grid{grid-template-columns:1fr}}
  </style>
  <script>${base}
  const msg = document.getElementById('msg');
  const statusLabels = { active: 'Active', trialing: 'Trialing', past_due: 'Past due', canceled: 'Canceled', unpaid: 'Unpaid', incomplete: 'Incomplete', incomplete_expired: 'Expired', inactive: 'Inactive', paused: 'Paused' };
  async function load(){
    try {
      const d = await api('/api/app/billing');
      document.getElementById('curPlan').textContent = d.label + ' (' + d.plan + ')';
      document.getElementById('curPrice').textContent = '$' + d.priceUsd + '/month';
      document.getElementById('curStatus').textContent = statusLabels[d.subscriptionStatus] || d.subscriptionStatus;
      document.getElementById('curRenew').textContent = d.currentPeriodEnd ? new Date(d.currentPeriodEnd).toLocaleDateString() : 'No active renewal';
      document.getElementById('curLimit').textContent = Number(d.monthlyCallLimit).toLocaleString() + ' calls/month';
      document.getElementById('curCancel').textContent = d.cancelAtPeriodEnd ? 'Cancels at period end' : 'Renews automatically';
      document.querySelectorAll('[data-plan-card]').forEach((el) => el.classList.toggle('is-current', el.getAttribute('data-plan-card') === d.plan));
      const portal = document.getElementById('portalBtn');
      if (portal) { portal.style.display = (d.canManage && d.hasStripeCustomer) ? '' : 'none'; portal.disabled = !d.stripeConfigured; }
      if (!d.stripeConfigured) showMsg(msg, 'Stripe is not configured on this deployment yet. Plans are shown but checkout is disabled until the owner adds the Stripe keys.', false);
      document.querySelectorAll('[data-upgrade]').forEach((b) => {
        const plan = b.getAttribute('data-upgrade');
        const p = (d.plans || []).find((x) => x.plan === plan);
        if (!p || !p.checkoutAvailable) { b.disabled = true; b.textContent = 'Not configured'; }
        else if (!d.canManage) { b.disabled = true; b.textContent = 'Owner/admin only'; }
        else { b.disabled = false; b.textContent = 'Choose ' + p.label; }
      });
      const params = new URLSearchParams(location.search);
      if (params.get('checkout') === 'success') showMsg(msg, 'Checkout completed. Your plan updates only after Stripe confirms the payment by webhook (usually a few seconds). Refresh this page to see the new status.', true);
      if (params.get('checkout') === 'cancel') showMsg(msg, 'Checkout canceled. No changes were made.', true);
    } catch(e) { showMsg(msg, e.message, false); }
  }
  document.querySelectorAll('[data-upgrade]').forEach((b) => b.addEventListener('click', async () => {
    const plan = b.getAttribute('data-upgrade');
    b.disabled = true;
    try { const res = await api('/api/app/billing/checkout', { method: 'POST', body: JSON.stringify({ plan }) }); if (res && res.url) location.href = res.url; }
    catch(e) { showMsg(msg, e.message, false); b.disabled = false; }
  }));
  const portal = document.getElementById('portalBtn');
  if (portal) portal.addEventListener('click', async () => {
    portal.disabled = true;
    try { const res = await api('/api/app/billing/portal', { method: 'POST', body: '{}' }); if (res && res.url) location.href = res.url; }
    catch(e) { showMsg(msg, e.message, false); portal.disabled = false; }
  });
  load();
  </script>`;
}
