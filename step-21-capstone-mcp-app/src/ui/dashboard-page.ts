import type { AppWorkspace } from "./app-shell";

export interface DashboardData {
  connected: boolean;
  error?: string;
  products?: number;
  lowStock?: number;
  suppliers?: number;
  openPurchaseOrders?: number;
  recentMovements?: Array<{ id: string; product: string; type: string; quantity: number; created_at: string }>;
  lowStockItems?: Array<{ name: string; sku: string; on_hand: number; reorder_point: number }>;
  recentPurchaseOrders?: Array<{ po_number: string; supplier: string; status: string; total: string }>;
}

function esc(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function fmtDate(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function statusBadge(status: string): string {
  const s = status.toLowerCase();
  const cls = s === "received" || s === "closed" ? "badge-ok" : s === "draft" || s === "pending" ? "badge-warn" : "badge-neutral";
  return `<span class="badge ${cls}">${esc(status)}</span>`;
}

function movementLabel(type: string): string {
  return type.replace(/_/g, " ");
}

export function renderDashboardContent(workspace: AppWorkspace, data: DashboardData): string {
  const dataNotice = data.connected
    ? `<div class="notice notice-info" style="margin-bottom:16px;">Showing live inventory summary for <strong>${esc(workspace.name)}</strong>. Sections with no records show empty states.</div>`
    : `<div class="notice notice-info" style="margin-bottom:16px;"><strong>Live data unavailable.</strong> The dashboard layout is ready, but Stockroom could not load live inventory data${data.error ? ` (${esc(data.error)})` : ""}. No sample metrics are shown.</div>`;

  const kpi = (label: string, value: number | undefined, meta: string) => {
    const display = typeof value === "number" ? String(value) : "—";
    const metaText = typeof value === "number" ? meta : "Connect database to load";
    return `<div class="card card-pad">
      <div class="kpi-label">${esc(label)}</div>
      <div class="kpi-value">${esc(display)}</div>
      <div class="kpi-meta"><span class="dot" aria-hidden="true"></span><span>${esc(metaText)}</span></div>
    </div>`;
  };

  const movements = data.recentMovements ?? [];
  const lowStock = data.lowStockItems ?? [];
  const pos = data.recentPurchaseOrders ?? [];

  const movementRows = movements.length
    ? movements.map((m) => `<tr>
        <td>${esc(m.product)}</td>
        <td>${esc(movementLabel(m.type))}</td>
        <td>${esc(String(m.quantity))}</td>
        <td>${esc(fmtDate(m.created_at))}</td>
      </tr>`).join("")
    : `<tr><td colspan="4" class="table-empty">No stock movements recorded yet.</td></tr>`;

  const lowStockRows = lowStock.length
    ? lowStock.map((i) => `<tr>
        <td><div style="font-weight:600;color:#24324a">${esc(i.name)}</div><div style="font-size:12px;color:#6b778c">${esc(i.sku)}</div></td>
        <td>${esc(String(i.on_hand))}</td>
        <td>${esc(String(i.reorder_point))}</td>
        <td><span class="badge badge-warn">Low stock</span></td>
      </tr>`).join("")
    : `<tr><td colspan="4" class="table-empty">No low-stock items. Products below their reorder point will appear here.</td></tr>`;

  const poRows = pos.length
    ? pos.map((p) => `<tr>
        <td style="font-weight:600;color:#24324a">${esc(p.po_number)}</td>
        <td>${esc(p.supplier)}</td>
        <td>${statusBadge(p.status)}</td>
        <td>${esc(p.total)}</td>
      </tr>`).join("")
    : `<tr><td colspan="4" class="table-empty">No purchase orders yet. New and in-progress orders will appear here.</td></tr>`;

  const activity = movements.length
    ? `<div class="list">${movements.slice(0, 5).map((m) => `
        <div class="list-item">
          <span class="list-dot" aria-hidden="true"></span>
          <div>
            <div class="list-title">${esc(m.product)} · ${esc(movementLabel(m.type))}</div>
            <div class="list-meta">Qty ${esc(String(m.quantity))} · ${esc(fmtDate(m.created_at))}</div>
          </div>
        </div>`).join("")}</div>`
    : `<div class="empty-state">
        <div class="empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 8v5l3 2"/><circle cx="12" cy="12" r="9"/></svg></div>
        <h3 class="empty-title">No recent activity</h3>
        <p class="empty-text">Recent stock movements and inventory activity will show up here as your team works.</p>
      </div>`;

  return `<div>
    <div class="page-header">
      <div class="page-header-main">
        <div class="page-eyebrow">Overview</div>
        <h1 class="page-title">Dashboard</h1>
        <p class="page-description">Monitor inventory health, purchasing activity, and stock movement for <strong>${esc(workspace.name)}</strong>.</p>
      </div>
      <div class="page-actions">
        <span class="badge badge-neutral">Workspace: ${esc(workspace.name)}</span>
        <span class="badge badge-neutral">Role: ${esc(workspace.role.replace(/_/g, " "))}</span>
      </div>
    </div>

    ${dataNotice}

    <section aria-label="Key metrics" class="grid-cards">
      ${kpi("Products", data.products, "Active products in catalog")}
      ${kpi("Low stock items", data.lowStock, "At or below reorder point")}
      ${kpi("Suppliers", data.suppliers, "Active supplier records")}
      ${kpi("Open purchase orders", data.openPurchaseOrders, "Draft, submitted, or partial")}
    </section>

    <div class="content-grid">
      <section class="section-card" aria-labelledby="inventory-overview-title">
        <div class="section-head">
          <div>
            <h2 class="section-title" id="inventory-overview-title">Inventory overview</h2>
            <p class="section-sub">Recent stock movements across your workspace.</p>
          </div>
        </div>
        <div class="section-body">
          <div class="table-wrap" tabindex="0" role="region" aria-label="Recent stock movements table">
            <table class="table">
              <thead><tr><th>Product</th><th>Movement</th><th>Quantity</th><th>Date</th></tr></thead>
              <tbody>${movementRows}</tbody>
            </table>
          </div>
        </div>
      </section>

      <section class="section-card" aria-labelledby="recent-activity-title">
        <div class="section-head">
          <div>
            <h2 class="section-title" id="recent-activity-title">Recent activity</h2>
            <p class="section-sub">Latest updates from inventory operations.</p>
          </div>
        </div>
        <div class="section-body">
          ${activity}
        </div>
      </section>
    </div>

    <div class="split">
      <section class="section-card" aria-labelledby="low-stock-title">
        <div class="section-head">
          <div>
            <h2 class="section-title" id="low-stock-title">Low stock</h2>
            <p class="section-sub">Products that need attention before they run out.</p>
          </div>
          <span class="badge ${lowStock.length ? "badge-warn" : "badge-neutral"}">${lowStock.length ? `${lowStock.length} item${lowStock.length === 1 ? "" : "s"}` : "No alerts"}</span>
        </div>
        <div class="section-body">
          <div class="table-wrap" tabindex="0" role="region" aria-label="Low stock table">
            <table class="table">
              <thead><tr><th>Product</th><th>On hand</th><th>Reorder point</th><th>Status</th></tr></thead>
              <tbody>${lowStockRows}</tbody>
            </table>
          </div>
        </div>
      </section>

      <section class="section-card" aria-labelledby="po-title">
        <div class="section-head">
          <div>
            <h2 class="section-title" id="po-title">Purchase orders</h2>
            <p class="section-sub">Recent purchasing activity and order status.</p>
          </div>
        </div>
        <div class="section-body">
          <div class="table-wrap" tabindex="0" role="region" aria-label="Purchase orders table">
            <table class="table">
              <thead><tr><th>PO</th><th>Supplier</th><th>Status</th><th>Total</th></tr></thead>
              <tbody>${poRows}</tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  </div>`;
}
