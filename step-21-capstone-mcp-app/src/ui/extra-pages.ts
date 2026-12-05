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
  <div class="section-body"><div class="table-wrap"><table class="table"><thead><tr><th>SO #</th><th>Customer</th><th>Status</th><th>Payment</th><th>Items</th><th>Total</th><th>Created</th><th>Action</th></tr></thead><tbody id="rows"><tr><td colspan="8" class="table-empty">Loading...</td></tr></tbody></table></div></div></section>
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
  function payBadge(s){ const map={unpaid:'badge-neutral',pending:'badge-warn',paid:'badge-ok',failed:'badge-danger',refunded:'badge-neutral'}; return '<span class="badge '+(map[s]||'badge-neutral')+'">'+esc(s||'unpaid')+'</span>'; }
  function itemRow(it={}){ return '<tr><td><select class="input item-product">'+products.map(p=>'<option value="'+esc(p.product_id)+'"'+(it.productId===p.product_id?' selected':'')+'>'+esc(p.name)+' ('+esc(p.sku)+')</option>').join('')+'</select></td><td><input class="input item-qty" type="number" min="1" value="'+(it.quantity||1)+'"></td><td><input class="input item-price" type="number" min="0" value="'+(it.unitPriceCents??0)+'"></td><td><button type="button" class="btn" onclick="this.closest(\'tr\').remove()">Remove</button></td></tr>'; }
  async function loadRefs(){ [products, customers] = await Promise.all([api('/api/app/products?active=true'), api('/api/app/customers')]); const sel=document.getElementById('customerId'); sel.innerHTML='<option value="">Walk-in / none</option>'+customers.map(c=>'<option value="'+esc(c.customer_id)+'">'+esc(c.name)+'</option>').join(''); }
  async function load(){ rows.innerHTML='<tr><td colspan="8" class="table-empty">Loading...</td></tr>'; try{ const st=document.getElementById('statusFilter').value; const data=await api('/api/app/sales-orders'+(st?'?status='+encodeURIComponent(st):'')); if(!data.length){ rows.innerHTML='<tr><td colspan="8" class="table-empty">No sales orders yet.</td></tr>'; return; } rows.innerHTML=data.map(o=>{ const next = o.status==='draft'?'confirmed':(o.status==='confirmed'?'fulfilled':''); const btn = next ? '<button class="btn btn-primary" data-action="status" data-id="'+esc(o.so_id)+'" data-next="'+next+'">'+(next==='confirmed'?'Confirm':'Fulfill')+'</button>' : (o.status==='draft'?'<span class="muted">-</span>':'<span class="muted">-</span>'); const cancel = (o.status==='draft'||o.status==='confirmed') ? ' <button class="btn" data-action="status" data-id="'+esc(o.so_id)+'" data-next="cancelled">Cancel</button>' : ''; const pay = (o.payment_status!=='paid' && (o.status==='confirmed'||o.status==='fulfilled')) ? ' <button class="btn" data-action="pay" data-id="'+esc(o.so_id)+'">Collect payment</button>' : ''; return '<tr><td><strong>'+esc(o.so_number)+'</strong></td><td>'+esc(o.customer_name||'Walk-in')+'</td><td>'+statusBadge(o.status)+'</td><td>'+payBadge(o.payment_status)+'</td><td>'+esc(o.item_count)+'</td><td>$'+money(o.total_cents)+'</td><td>'+esc(String(o.created_at||'').slice(0,10))+'</td><td>'+btn+cancel+pay+'</td></tr>'; }).join(''); } catch(e){ rows.innerHTML='<tr><td colspan="8" class="table-empty">Could not load sales orders.</td></tr>'; showMsg(msg,e.message,false); } }
  document.getElementById('newSoBtn').addEventListener('click', async ()=>{ await loadRefs(); document.getElementById('form').reset(); document.getElementById('items').innerHTML=itemRow(); document.getElementById('formMsg').style.display='none'; dlg.showModal(); });
  document.getElementById('addItem').addEventListener('click', ()=>{ document.getElementById('items').insertAdjacentHTML('beforeend', itemRow()); });
  document.getElementById('closeDlg').addEventListener('click', ()=>dlg.close());
  document.getElementById('cancel').addEventListener('click', ()=>dlg.close());
  document.getElementById('form').addEventListener('submit', async (e)=>{ e.preventDefault(); const fm=document.getElementById('formMsg'); try{ const items=[...document.querySelectorAll('#items tr')].map(tr=>({ productId: tr.querySelector('.item-product').value, quantity: Number(tr.querySelector('.item-qty').value), unitPriceCents: Number(tr.querySelector('.item-price').value) })); if(!items.length) throw new Error('Add at least one item.'); const payload={ customerId: document.getElementById('customerId').value || undefined, soNumber: document.getElementById('soNumber').value.trim() || undefined, notes: document.getElementById('notes').value.trim() || undefined, items }; await api('/api/app/sales-orders',{method:'POST', body: JSON.stringify(payload)}); dlg.close(); showMsg(msg,'Sales order created.',true); load(); } catch(err){ showMsg(fm, err.message, false); } });
  document.getElementById('rows').addEventListener('click', async (e)=>{
    const payBtn=e.target.closest('[data-action="pay"]');
    if(payBtn){ if(!confirm('Create a secure Stripe payment link for this sales order?')) return; payBtn.disabled=true; try{ const res=await api('/api/app/sales-orders/'+payBtn.getAttribute('data-id')+'/pay',{method:'POST', body:'{}'}); if(res && res.url) location.href=res.url; } catch(err){ showMsg(msg, err.message, false); payBtn.disabled=false; } return; }
    const btn=e.target.closest('[data-action="status"]'); if(!btn) return; const id=btn.getAttribute('data-id'); const next=btn.getAttribute('data-next'); const label = next==='fulfilled' ? 'Fulfill this order? This will deduct stock.' : (next==='cancelled'?'Cancel this order?':'Confirm this order?'); if(!confirm(label)) return; try{ await api('/api/app/sales-orders/'+id+'/status',{method:'POST', body: JSON.stringify({status:next})}); showMsg(msg,'Order updated.',true); load(); } catch(err){ showMsg(msg, err.message, false); } });
  document.getElementById('statusFilter').addEventListener('change', load);
  const payParams=new URLSearchParams(location.search);
  if(payParams.get('payment')==='success') showMsg(msg,'Payment completed. The order shows Paid only after Stripe confirms it by webhook; refresh in a few seconds.',true);
  if(payParams.get('payment')==='cancel') showMsg(msg,'Payment canceled. No changes were made.',true);
  load();
  </script>`;
}

export function renderMcpToolsPage(origin: string): string {
  const tools = ['list_products','get_product','create_product','update_product','list_suppliers','get_supplier','create_supplier','update_supplier','list_stock_levels','get_low_stock_products','record_stock_movement','list_stock_movements','list_purchase_orders','get_purchase_order','create_purchase_order','update_purchase_order','show_products','show_stock_levels','show_reorder_form','show_purchase_order','inventory_dashboard','list_my_companies','get_company_settings','update_company_settings','update_company_playbook','invite_member','remove_member','get_my_plan','upgrade_plan','add_to_draft','view_draft','clear_draft'];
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
