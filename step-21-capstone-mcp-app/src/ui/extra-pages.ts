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
  return `${pageHeader("Sales", "Customers", "Manage customers for sales orders. Real DB records, tenant-scoped.", `<button class="btn btn-primary" id="newCustomerBtn" type="button">Add customer</button>`)}
  <div id="msg" class="notice" style="display:none;margin-bottom:16px;"></div>
  <section class="section-card"><div class="section-head"><div><h2 class="section-title">Customers</h2><p class="section-sub">Customers belong to this workspace only.</p></div><input id="search" class="input" placeholder="Search name or email" style="max-width:260px;"></div>
  <div class="section-body"><div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Created</th></tr></thead><tbody id="rows"><tr><td colspan="4" class="table-empty">Loading...</td></tr></tbody></table></div></div></section>
  <dialog id="dlg" class="modal"><form id="form" method="dialog" class="modal-card"><div class="modal-head"><h2>Add customer</h2><button type="button" class="icon-btn" id="closeDlg" aria-label="Close">×</button></div>
  <div class="modal-body grid-form">
    <label>Name<input id="cName" class="input" required maxlength="200"></label>
    <label>Email<input id="cEmail" class="input" type="email" maxlength="200"></label>
    <label>Phone<input id="cPhone" class="input" maxlength="60"></label>
    <label>Address<input id="cAddress" class="input" maxlength="500"></label>
    <div id="formMsg" class="notice" style="display:none;grid-column:1/-1;"></div>
  </div><div class="modal-foot"><button type="button" class="btn" id="cancel">Cancel</button><button type="submit" class="btn btn-primary">Save customer</button></div></form></dialog>
  <style>.input{height:38px;padding:8px 12px;border:1px solid #d7deea;border-radius:10px;background:#fff;font:inherit;font-size:14px;color:#1f2937;width:100%}.modal{border:0;padding:0;background:transparent;max-width:700px;width:calc(100% - 24px)}.modal::backdrop{background:rgba(15,23,42,.35)}.modal-card{background:#fff;border:1px solid #e6eaf1;border-radius:16px;box-shadow:0 20px 40px rgba(16,24,40,.18);overflow:hidden}.modal-head{display:flex;justify-content:space-between;align-items:center;padding:18px 20px;border-bottom:1px solid #edf0f5}.modal-head h2{margin:0;font-size:20px}.modal-body{padding:20px}.modal-foot{display:flex;justify-content:flex-end;gap:10px;padding:16px 20px;border-top:1px solid #edf0f5;background:#fbfcfe}.grid-form{display:grid;grid-template-columns:1fr 1fr;gap:14px}.grid-form label{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:#425166}.notice-error{background:#fef2f3;border:1px solid #f4c7cd;color:#b13a48}.notice-ok{background:#ecf9f2;border:1px solid #cfe8d8;color:#1f7a55}@media(max-width:700px){.grid-form{grid-template-columns:1fr}}</style>
  <script>${base}
  const rows=document.getElementById('rows'); const msg=document.getElementById('msg'); const dlg=document.getElementById('dlg');
  async function load(){ rows.innerHTML='<tr><td colspan="4" class="table-empty">Loading...</td></tr>'; try{ const q=document.getElementById('search').value.trim(); const data=await api('/api/app/customers'+(q?'?search='+encodeURIComponent(q):'')); if(!data.length){ rows.innerHTML='<tr><td colspan="4" class="table-empty">No customers yet.</td></tr>'; return; } rows.innerHTML=data.map(c=>'<tr><td><strong>'+esc(c.name)+'</strong></td><td>'+esc(c.email||'-')+'</td><td>'+esc(c.phone||'-')+'</td><td>'+esc(String(c.created_at||'').slice(0,10))+'</td></tr>').join(''); } catch(e){ rows.innerHTML='<tr><td colspan="4" class="table-empty">Could not load customers.</td></tr>'; showMsg(msg,e.message,false); } }
  document.getElementById('newCustomerBtn').addEventListener('click', ()=>{ document.getElementById('form').reset(); document.getElementById('formMsg').style.display='none'; dlg.showModal(); });
  document.getElementById('closeDlg').addEventListener('click', ()=>dlg.close());
  document.getElementById('cancel').addEventListener('click', ()=>dlg.close());
  document.getElementById('form').addEventListener('submit', async (e)=>{ e.preventDefault(); const fm=document.getElementById('formMsg'); try{ await api('/api/app/customers',{method:'POST', body: JSON.stringify({ name:document.getElementById('cName').value.trim(), email:document.getElementById('cEmail').value.trim()||undefined, phone:document.getElementById('cPhone').value.trim()||undefined, address:document.getElementById('cAddress').value.trim()||undefined })}); dlg.close(); showMsg(msg,'Customer created.',true); load(); } catch(err){ showMsg(fm, err.message, false); } });
  document.getElementById('search').addEventListener('input', ()=>{ clearTimeout(window.__t); window.__t=setTimeout(load,250); });
  load();
  </script>`;
}

export function renderOrdersPage(): string {
  return `${pageHeader("Sales", "Sales Orders", "Create and fulfill customer sales orders. Fulfillment deducts stock (real DB transaction).", `<button class="btn btn-primary" id="newSoBtn" type="button">New sales order</button>`)}
  <div id="msg" class="notice" style="display:none;margin-bottom:16px;"></div>
  <section class="section-card"><div class="section-head"><div><h2 class="section-title">Sales orders</h2><p class="section-sub">Draft → Confirmed → Fulfilled. Fulfillment records sold stock movement.</p></div>
    <select id="statusFilter" class="input" style="max-width:200px;"><option value="">All statuses</option><option value="draft">Draft</option><option value="confirmed">Confirmed</option><option value="fulfilled">Fulfilled</option><option value="cancelled">Cancelled</option></select></div>
  <div class="section-body"><div class="table-wrap"><table class="table"><thead><tr><th>SO #</th><th>Customer</th><th>Status</th><th>Items</th><th>Total</th><th>Created</th><th>Action</th></tr></thead><tbody id="rows"><tr><td colspan="7" class="table-empty">Loading...</td></tr></tbody></table></div></div></section>
  <dialog id="dlg" class="modal"><form id="form" method="dialog" class="modal-card" style="max-width:860px;"><div class="modal-head"><h2>New sales order</h2><button type="button" class="icon-btn" id="closeDlg" aria-label="Close">×</button></div>
  <div class="modal-body">
    <div class="grid-form">
      <label>Customer (optional)<select id="customerId" class="input"><option value="">Walk-in / none</option></select></label>
      <label>SO number (optional)<input id="soNumber" class="input" maxlength="80" placeholder="Auto"></label>
      <label style="grid-column:1/-1;">Notes<input id="notes" class="input" maxlength="2000"></label>
    </div>
    <div style="margin-top:14px;"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;"><strong>Items</strong><button type="button" class="btn" id="addItem">Add item</button></div>
    <div class="table-wrap"><table class="table"><thead><tr><th>Product</th><th>Qty</th><th>Unit price (cents)</th><th></th></tr></thead><tbody id="items"></tbody></table></div></div>
    <div id="formMsg" class="notice" style="display:none;margin-top:12px;"></div>
  </div><div class="modal-foot"><button type="button" class="btn" id="cancel">Cancel</button><button type="submit" class="btn btn-primary">Create order</button></div></form></dialog>
  <style>.input{height:38px;padding:8px 12px;border:1px solid #d7deea;border-radius:10px;background:#fff;font:inherit;font-size:14px;color:#1f2937;width:100%}.modal{border:0;padding:0;background:transparent;max-width:900px;width:calc(100% - 24px)}.modal::backdrop{background:rgba(15,23,42,.35)}.modal-card{background:#fff;border:1px solid #e6eaf1;border-radius:16px;box-shadow:0 20px 40px rgba(16,24,40,.18);overflow:hidden}.modal-head{display:flex;justify-content:space-between;align-items:center;padding:18px 20px;border-bottom:1px solid #edf0f5}.modal-head h2{margin:0;font-size:20px}.modal-body{padding:20px}.modal-foot{display:flex;justify-content:flex-end;gap:10px;padding:16px 20px;border-top:1px solid #edf0f5;background:#fbfcfe}.grid-form{display:grid;grid-template-columns:1fr 1fr;gap:14px}.grid-form label{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:#425166}.notice-error{background:#fef2f3;border:1px solid #f4c7cd;color:#b13a48}.notice-ok{background:#ecf9f2;border:1px solid #cfe8d8;color:#1f7a55}@media(max-width:700px){.grid-form{grid-template-columns:1fr}}</style>
  <script>${base}
  const rows=document.getElementById('rows'); const msg=document.getElementById('msg'); const dlg=document.getElementById('dlg'); let products=[]; let customers=[];
  function statusBadge(s){ const map={draft:'badge-neutral',confirmed:'badge-warn',fulfilled:'badge-ok',cancelled:'badge-danger'}; return '<span class="badge '+(map[s]||'badge-neutral')+'">'+esc(s)+'</span>'; }
  function itemRow(it={}){ return '<tr><td><select class="input item-product">'+products.map(p=>'<option value="'+esc(p.product_id)+'"'+(it.productId===p.product_id?' selected':'')+'>'+esc(p.name)+' ('+esc(p.sku)+')</option>').join('')+'</select></td><td><input class="input item-qty" type="number" min="1" value="'+(it.quantity||1)+'"></td><td><input class="input item-price" type="number" min="0" value="'+(it.unitPriceCents??0)+'"></td><td><button type="button" class="btn" onclick="this.closest(\'tr\').remove()">Remove</button></td></tr>'; }
  async function loadRefs(){ [products, customers] = await Promise.all([api('/api/app/products?active=true'), api('/api/app/customers')]); const sel=document.getElementById('customerId'); sel.innerHTML='<option value="">Walk-in / none</option>'+customers.map(c=>'<option value="'+esc(c.customer_id)+'">'+esc(c.name)+'</option>').join(''); }
  async function load(){ rows.innerHTML='<tr><td colspan="7" class="table-empty">Loading...</td></tr>'; try{ const st=document.getElementById('statusFilter').value; const data=await api('/api/app/sales-orders'+(st?'?status='+encodeURIComponent(st):'')); if(!data.length){ rows.innerHTML='<tr><td colspan="7" class="table-empty">No sales orders yet.</td></tr>'; return; } rows.innerHTML=data.map(o=>{ const next = o.status==='draft'?'confirmed':(o.status==='confirmed'?'fulfilled':''); const btn = next ? '<button class="btn btn-primary" data-action="status" data-id="'+esc(o.so_id)+'" data-next="'+next+'">'+(next==='confirmed'?'Confirm':'Fulfill')+'</button>' : (o.status==='draft'?'<span class="muted">-</span>':'<span class="muted">-</span>'); const cancel = (o.status==='draft'||o.status==='confirmed') ? ' <button class="btn" data-action="status" data-id="'+esc(o.so_id)+'" data-next="cancelled">Cancel</button>' : ''; return '<tr><td><strong>'+esc(o.so_number)+'</strong></td><td>'+esc(o.customer_name||'Walk-in')+'</td><td>'+statusBadge(o.status)+'</td><td>'+esc(o.item_count)+'</td><td>$'+money(o.total_cents)+'</td><td>'+esc(String(o.created_at||'').slice(0,10))+'</td><td>'+btn+cancel+'</td></tr>'; }).join(''); } catch(e){ rows.innerHTML='<tr><td colspan="7" class="table-empty">Could not load sales orders.</td></tr>'; showMsg(msg,e.message,false); } }
  document.getElementById('newSoBtn').addEventListener('click', async ()=>{ await loadRefs(); document.getElementById('form').reset(); document.getElementById('items').innerHTML=itemRow(); document.getElementById('formMsg').style.display='none'; dlg.showModal(); });
  document.getElementById('addItem').addEventListener('click', ()=>{ document.getElementById('items').insertAdjacentHTML('beforeend', itemRow()); });
  document.getElementById('closeDlg').addEventListener('click', ()=>dlg.close());
  document.getElementById('cancel').addEventListener('click', ()=>dlg.close());
  document.getElementById('form').addEventListener('submit', async (e)=>{ e.preventDefault(); const fm=document.getElementById('formMsg'); try{ const items=[...document.querySelectorAll('#items tr')].map(tr=>({ productId: tr.querySelector('.item-product').value, quantity: Number(tr.querySelector('.item-qty').value), unitPriceCents: Number(tr.querySelector('.item-price').value) })); if(!items.length) throw new Error('Add at least one item.'); const payload={ customerId: document.getElementById('customerId').value || undefined, soNumber: document.getElementById('soNumber').value.trim() || undefined, notes: document.getElementById('notes').value.trim() || undefined, items }; await api('/api/app/sales-orders',{method:'POST', body: JSON.stringify(payload)}); dlg.close(); showMsg(msg,'Sales order created.',true); load(); } catch(err){ showMsg(fm, err.message, false); } });
  document.getElementById('rows').addEventListener('click', async (e)=>{ const btn=e.target.closest('[data-action="status"]'); if(!btn) return; const id=btn.getAttribute('data-id'); const next=btn.getAttribute('data-next'); const label = next==='fulfilled' ? 'Fulfill this order? This will deduct stock.' : (next==='cancelled'?'Cancel this order?':'Confirm this order?'); if(!confirm(label)) return; try{ await api('/api/app/sales-orders/'+id+'/status',{method:'POST', body: JSON.stringify({status:next})}); showMsg(msg,'Order updated.',true); load(); } catch(err){ showMsg(msg, err.message, false); } });
  document.getElementById('statusFilter').addEventListener('change', load);
  load();
  </script>`;
}

export function renderAiAssistantPage(): string {
  return `${pageHeader("AI & MCP", "AI Assistant", "Workspace-aware assistant. This page is honest about availability: no AI provider/key is configured in this build.", "")}
  <section class="section-card"><div class="section-head"><div><h2 class="section-title">Assistant</h2><p class="section-sub">Read-only inventory help. Destructive actions require explicit confirmation in product flows.</p></div></div>
  <div class="section-body">
    <div id="chat" style="border:1px solid #e6eaf1;border-radius:12px;padding:14px;min-height:220px;background:#fbfcfe;margin-bottom:12px;">
      <div class="notice" style="display:block;background:#eef4ff;border:1px solid #d8e5ff;color:#3557c7;">AI model integration is not configured for this staging build. No fake responses will be generated. You can still use the quick data checks below (real workspace data).</div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
      <button class="btn" type="button" data-q="low">Which products are low stock?</button>
      <button class="btn" type="button" data-q="pos">Which purchase orders are open?</button>
      <button class="btn" type="button" data-q="sos">Sales orders summary</button>
      <button class="btn" type="button" data-q="moves">Summarize recent stock movements</button>
    </div>
    <div style="display:flex;gap:10px;"><input id="q" class="input" placeholder="Ask about inventory (data-backed quick checks only)" style="flex:1;"><button id="send" class="btn btn-primary" type="button">Run check</button></div>
    <div id="err" class="notice notice-error" style="display:none;margin-top:10px;"></div>
  </div></section>
  <script>${base}
  const chat = document.getElementById('chat');
  function add(role, text){ const d=document.createElement('div'); d.style.margin='10px 0'; d.innerHTML='<div style="font-size:12px;color:#6a7687;font-weight:700;margin-bottom:4px">'+esc(role)+'</div><div style="white-space:pre-wrap;line-height:1.6;color:#24324a">'+esc(text)+'</div>'; chat.appendChild(d); }
  async function answer(kind){
    document.getElementById('err').style.display='none';
    try {
      if (kind==='low'){ const rows = await api('/api/app/low-stock'); add('Assistant', rows.length? ('Low stock products ('+rows.length+'):\\n' + rows.map(r=>'- '+r.name+' (SKU '+r.sku+'): on hand '+r.on_hand+', reorder point '+r.reorder_point).join('\\n')) : 'No low-stock products right now.'); return; }
      if (kind==='pos'){ const rows = await api('/api/app/purchase-orders'); const open = rows.filter(p=>!['received','cancelled'].includes(String(p.status))); add('Assistant', open.length? ('Open purchase orders ('+open.length+'):\\n'+open.map(p=>'- '+p.po_number+' ['+p.status+']').join('\\n')) : 'No open purchase orders.'); return; }
      if (kind==='sos'){ const rows = await api('/api/app/sales-orders'); add('Assistant', rows.length? ('Sales orders ('+rows.length+'):\\n'+rows.slice(0,10).map(o=>'- '+o.so_number+' ['+o.status+'] '+(o.customer_name||'Walk-in')+' $'+money(o.total_cents)).join('\\n')) : 'No sales orders yet.'); return; }
      if (kind==='moves'){ const rows = await api('/api/app/stock-movements?limit=10'); add('Assistant', rows.length? ('Recent movements:\\n'+rows.map(m=>'- '+m.movement_type+' '+m.quantity+' - '+(m.name||m.product_id)).join('\\n')) : 'No stock movements recorded.'); return; }
      add('Assistant','This staging build supports data-backed quick checks only (low stock, open POs, sales orders, recent movements). No AI model is configured.');
    } catch(e){ const el=document.getElementById('err'); el.textContent=e.message; el.style.display='block'; }
  }
  document.querySelectorAll('[data-q]').forEach(b=>b.addEventListener('click', ()=>answer(b.getAttribute('data-q'))));
  document.getElementById('send').addEventListener('click', ()=>{ const v=document.getElementById('q').value.toLowerCase(); if(v.includes('low')) return answer('low'); if(v.includes('purchase')||v.includes('po')) return answer('pos'); if(v.includes('sale')||v.includes('order')||v.includes('customer')) return answer('sos'); if(v.includes('movement')||v.includes('stock')) return answer('moves'); return answer('other'); });
  </script>`;
}

export function renderMcpToolsPage(): string {
  const tools = ['list_products','get_product','create_product','update_product','list_suppliers','get_supplier','create_supplier','update_supplier','list_stock_levels','get_low_stock_products','record_stock_movement','list_stock_movements','list_purchase_orders','get_purchase_order','create_purchase_order','update_purchase_order','show_products','show_stock_levels','show_reorder_form','show_purchase_order','inventory_dashboard'];
  return `${pageHeader("AI & MCP", "MCP Tools", "MCP endpoint and registered inventory tools/widgets for this workspace.", "")}
  <section class="section-card"><div class="section-body">
    <p style="margin:0 0 8px;"><strong>MCP endpoint:</strong> <code>/mcp</code> (on the deployed worker URL)</p>
    <p style="margin:0 0 8px;color:#55657a;line-height:1.7;">Auth: Better Auth MCP/OAuth flow. Real Claude/ChatGPT host compatibility is <strong>NOT VERIFIED</strong> in this environment.</p>
    <p style="margin:0 0 14px;color:#55657a;line-height:1.7;">All tool calls are server-side, authenticated, tenant-scoped, and role-checked. Mutations require explicit intent/confirmation.</p>
    <div class="table-wrap"><table class="table"><thead><tr><th>Tool / Widget tool</th><th>Status</th></tr></thead><tbody>${tools.map(t=>`<tr><td><code>${esc(t)}</code></td><td><span class="badge badge-ok">Registered (local)</span></td></tr>`).join('')}</tbody></table></div>
  </div></section>`;
}

export function renderTeamPage(orgName: string, role: string, email: string): string {
  return `${pageHeader("Workspace", "Team & Administration", "Organization membership is managed by the existing Better Auth organization system.", "")}
  <section class="section-card"><div class="section-body">
    <div class="grid-form">
      <div class="field"><span class="muted">Organization</span><div>${esc(orgName)}</div></div>
      <div class="field"><span class="muted">Your role</span><div>${esc(role)}</div></div>
      <div class="field"><span class="muted">Signed in as</span><div>${esc(email)}</div></div>
    </div>
    <div class="notice" style="display:block;margin-top:16px;background:#f8fafc;border:1px solid #e6eaf1;color:#55657a;">Member invitation/management UI is not fully exposed in this Step 21 staging build. Auth/org membership remains handled by existing Better Auth + DB data; no second auth system.</div>
  </div></section>`;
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
