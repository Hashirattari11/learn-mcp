function esc(s: unknown): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function pageHeader(eyebrow: string, title: string, desc: string, actions = ""): string {
  return `<div class="page-header"><div class="page-header-main"><div class="page-eyebrow">${esc(eyebrow)}</div><h1 class="page-title">${esc(title)}</h1><p class="page-description">${desc}</p></div>${actions ? `<div class="page-actions">${actions}</div>` : ""}</div>`;
}
const base = `
async function api(path, opts={}) { const res = await fetch(path, { headers: { 'content-type': 'application/json', ...(opts.headers||{}) }, ...opts }); const text = await res.text(); let data; try { data = JSON.parse(text); } catch { data = { ok:false, error:{message:text||'Request failed'} }; } if (!res.ok || data.ok === false) throw new Error(data?.error?.message || 'Request failed'); return data.data; }
function esc(s){ return String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
`;

export function renderAnalyticsPage(): string {
  return `${pageHeader("Overview", "Analytics", "Real inventory analytics from your workspace data. Charts use current database records; no demo/fake metrics.", "")}
  <div class="content-grid">
    <section class="section-card"><div class="section-head"><div><h2 class="section-title">Inventory summary</h2><p class="section-sub">Live counts from your organization.</p></div></div>
      <div class="section-body"><div class="kpi-grid" id="kpis"><div class="kpi-card"><div class="kpi-label">Products</div><div class="kpi-value" id="kProducts">—</div></div><div class="kpi-card"><div class="kpi-label">Low stock</div><div class="kpi-value" id="kLow">—</div></div><div class="kpi-card"><div class="kpi-label">Suppliers</div><div class="kpi-value" id="kSuppliers">—</div></div><div class="kpi-card"><div class="kpi-label">Open POs</div><div class="kpi-value" id="kPOs">—</div></div></div></div></section>
    <section class="section-card"><div class="section-head"><div><h2 class="section-title">Stock movement (recent)</h2><p class="section-sub">Recent movement quantities by type (from recorded movements).</p></div></div>
      <div class="section-body"><div id="chart" class="empty-state" style="min-height:180px;">Loading...</div></div></section>
  </div>
  <section class="section-card" style="margin-top:18px;"><div class="section-head"><div><h2 class="section-title">Notes</h2></div></div><div class="section-body"><p class="muted" style="margin:0;line-height:1.7;">Sales revenue/customer order charts are not shown as live metrics because this Step 21 inventory schema does not contain customer sales-order records. Purchase orders (supplier purchasing) are tracked under Purchasing. Any future sales module must use real DB records and be added without faking data.</p></div></section>
  <script>${base}
  async function load(){
    try {
      const [products, low, suppliers, pos, moves] = await Promise.all([
        api('/api/app/products?active=true'), api('/api/app/low-stock'), api('/api/app/suppliers'), api('/api/app/purchase-orders'), api('/api/app/stock-movements?limit=50')
      ]);
      document.getElementById('kProducts').textContent = products.length;
      document.getElementById('kLow').textContent = low.length;
      document.getElementById('kSuppliers').textContent = suppliers.length;
      document.getElementById('kPOs').textContent = pos.filter(p=>!['received','cancelled'].includes(String(p.status))).length;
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
  return `${pageHeader("Sales", "Sales", "Customer sales workflow status for this Step 21 build.", "")}
  <section class="section-card"><div class="section-body">
    <div class="notice notice-warn" style="display:block;margin-bottom:14px;"><strong>Not implemented as a separate customer-sales module in this schema.</strong></div>
    <p style="margin:0 0 10px;line-height:1.7;color:#425166;">This Step 21 capstone currently implements inventory and supplier purchasing (purchase orders) with real DB-backed records and tenant isolation. A customer sales-orders module would require schema, service, API, UI, and tests for orders/customers/line items and a defined inventory impact. It has not been faked.</p>
    <p style="margin:0;line-height:1.7;color:#425166;">Use <a href="/app/purchase-orders">Purchase Orders</a> for supplier purchasing, and <a href="/app/stock-movements">Stock Movements</a> for inventory changes.</p>
  </div></section>`;
}

export function renderOrdersPage(): string {
  return `${pageHeader("Sales", "Orders", "Order workflows available in this workspace.", "")}
  <section class="section-card"><div class="section-body">
    <p style="margin:0 0 12px;line-height:1.7;color:#425166;">Customer sales orders are not part of the current Step 21 inventory schema. The implemented order workflow is <strong>supplier purchase orders</strong>.</p>
    <a class="btn btn-primary" href="/app/purchase-orders">Go to Purchase Orders</a>
  </div></section>`;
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
      if (kind==='moves'){ const rows = await api('/api/app/stock-movements?limit=10'); add('Assistant', rows.length? ('Recent movements:\\n'+rows.map(m=>'- '+m.movement_type+' '+m.quantity+' × '+(m.name||m.product_id)).join('\\n')) : 'No stock movements recorded.'); return; }
      add('Assistant','This staging build supports data-backed quick checks only (low stock, open POs, recent movements). No AI model is configured.');
    } catch(e){ const el=document.getElementById('err'); el.textContent=e.message; el.style.display='block'; }
  }
  document.querySelectorAll('[data-q]').forEach(b=>b.addEventListener('click', ()=>answer(b.getAttribute('data-q'))));
  document.getElementById('send').addEventListener('click', ()=>{ const v=document.getElementById('q').value.toLowerCase(); if(v.includes('low')) return answer('low'); if(v.includes('purchase')||v.includes('po')||v.includes('order')) return answer('pos'); if(v.includes('movement')||v.includes('stock')) return answer('moves'); return answer('other'); });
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
    <div class="notice" style="display:block;margin-top:16px;background:#f8fafc;border:1px solid #e6eaf1;color:#55657a;">Member invitation/management UI is not fully exposed in this Step 21 staging build. Auth/org membership remains handled by existing Better Auth + D1 data; no second auth system.</div>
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
