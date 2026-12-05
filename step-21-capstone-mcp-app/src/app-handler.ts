import { createAuth, getAuthDb, type AuthEnv } from "./auth";
import { resolveTenant } from "./tenant";
import { renderAccessDeniedPage, renderAppShell, renderComingSoonPage, type AppUser, type AppWorkspace } from "./ui/app-shell";
import { findNavItem } from "./ui/nav";
import { renderDashboardContent, type DashboardData } from "./ui/dashboard-page";
import { renderLowStockPage, renderProductsPage, renderPurchaseOrdersPage, renderReorderPage, renderStockLevelsPage, renderStockMovementsPage, renderSuppliersPage } from "./ui/inventory-pages";
import { renderAnalyticsPage, renderSalesPage, renderOrdersPage, renderMcpToolsPage, renderTeamPage, renderSettingsPage, renderBillingPage } from "./ui/extra-pages";

type Auth = ReturnType<typeof createAuth>;

function html(htmlBody: string, status = 200): Response {
  return new Response(htmlBody, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

function redirect(location: string, status = 302): Response {
  return new Response(null, { status, headers: { location, "cache-control": "no-store" } });
}

function getAppPath(pathname: string): string {
  const p = pathname.replace(/\/+$/, "") || "/";
  return p;
}

async function getWorkspaceName(db: any, orgId: string): Promise<string> {
  try {
    // Better Auth organization plugin stores orgs in "organization" table.
    const row = await db
      .prepare('SELECT "name" AS name FROM "organization" WHERE "id" = ? LIMIT 1')
      .bind(orgId)
      .first();
    if (row?.name && row.name.trim()) return row.name.trim();
  } catch {
    // fall back to a stable generic label
  }
  return "Stockroom Workspace";
}

async function loadDashboardData(env: unknown, orgId: string): Promise<DashboardData> {
  const hyperdrive = (env as { HYPERDRIVE?: { connectionString?: string } })?.HYPERDRIVE;
  const connectionString = hyperdrive?.connectionString;
  if (!connectionString) {
    return { connected: false, error: "database connection is not configured" };
  }

  try {
    const pg = await import("pg");
    const client = new pg.Client({ connectionString });
    await client.connect();
    try {
      // Set tenant context for RLS. Use parameterized set_config.
      await client.query("select set_config('app.tenant_id', $1, true)", [orgId]);

      const [products, lowStock, suppliers, openPos, movements, lowStockItems, recentPos] = await Promise.all([
        client.query("select count(*)::int as count from products where active = true"),
        client.query("select count(*)::int as count from inventory_levels il join products p on p.id = il.product_id where p.active = true and il.on_hand <= p.reorder_point"),
        client.query("select count(*)::int as count from suppliers"),
        client.query("select count(*)::int as count from purchase_orders where status in ('draft','submitted','partially_received','approved')"),
        client.query(
          `select sm.id::text as id, p.name as product, sm.movement_type as type, sm.quantity::int as quantity, sm.created_at
           from stock_movements sm join products p on p.id = sm.product_id
           order by sm.created_at desc limit 5`,
        ),
        client.query(
          `select p.name, p.sku, il.on_hand::int as on_hand, p.reorder_point::int as reorder_point
           from inventory_levels il join products p on p.id = il.product_id
           where p.active = true and il.on_hand <= p.reorder_point
           order by il.on_hand asc, p.name asc limit 5`,
        ),
        client.query(
          `select po.po_number, s.name as supplier, po.status, po.total_amount::text as total
           from purchase_orders po join suppliers s on s.id = po.supplier_id
           order by po.created_at desc limit 5`,
        ),
      ]);

      return {
        connected: true,
        products: Number(products.rows[0]?.count ?? 0),
        lowStock: Number(lowStock.rows[0]?.count ?? 0),
        suppliers: Number(suppliers.rows[0]?.count ?? 0),
        openPurchaseOrders: Number(openPos.rows[0]?.count ?? 0),
        recentMovements: movements.rows.map((r: any) => ({
          id: String(r.id),
          product: String(r.product),
          type: String(r.type),
          quantity: Number(r.quantity),
          created_at: new Date(r.created_at).toISOString(),
        })),
        lowStockItems: lowStockItems.rows.map((r: any) => ({
          name: String(r.name),
          sku: String(r.sku),
          on_hand: Number(r.on_hand),
          reorder_point: Number(r.reorder_point),
        })),
        recentPurchaseOrders: recentPos.rows.map((r: any) => ({
          po_number: String(r.po_number),
          supplier: String(r.supplier),
          status: String(r.status),
          total: String(r.total),
        })),
      };
    } finally {
      await client.end().catch(() => {});
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    // Do not leak internals; give a safe generic message.
    const safe = /connect|timeout|hyperdrive|database|auth/i.test(message)
      ? "database connection unavailable"
      : "could not load dashboard data";
    return { connected: false, error: safe };
  }
}

export async function handleAppRequest(request: Request, authEnv: AuthEnv, auth: Auth): Promise<Response | null> {
  const url = new URL(request.url);
  const pathname = getAppPath(url.pathname);

  if (pathname !== "/app" && !pathname.startsWith("/app/")) return null;

  // Only GET/HEAD for app shell pages in Phase 3.
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  }

  // Require authenticated session.
  const session = await auth.api.getSession({ headers: request.headers });
  const user = session?.user as { id?: string; name?: string | null; email?: string } | undefined;
  if (!session || !user?.id || !user?.email) {
    const next = encodeURIComponent(pathname + url.search);
    return redirect(`/sign-in?next=${next}`, 302);
  }

  const appUser: AppUser = { id: user.id, name: user.name ?? null, email: user.email };

  // Resolve authorized org membership. Never trust org from query/path.
  const authDb = getAuthDb(authEnv);
  const tenant = await resolveTenant(authDb as any, user.id);
  if (!tenant) {
    return html(renderAccessDeniedPage(appUser), 403);
  }

  const workspace: AppWorkspace = {
    orgId: tenant.orgId,
    role: tenant.role,
    name: await getWorkspaceName(authDb as any, tenant.orgId),
  };

  if (pathname === "/app") {
    return redirect("/app/dashboard", 302);
  }

  // AI Assistant page was replaced by the floating chat widget; keep old links working.
  if (pathname === "/app/ai-assistant") {
    return redirect("/app/dashboard", 302);
  }

  if (pathname === "/app/dashboard") {
    const data = await loadDashboardData(authEnv, tenant.orgId);
    return html(
      renderAppShell({
        title: "Dashboard",
        description: "Inventory overview",
        pathname,
        user: appUser,
        workspace,
        content: renderDashboardContent(workspace, data),
      }),
    );
  }

  const pageMap: Record<string, { title: string; render: () => string }> = {
    "/app/products": { title: "Products", render: renderProductsPage },
    "/app/stock": { title: "Stock Levels", render: renderStockLevelsPage },
    "/app/stock-levels": { title: "Stock Levels", render: renderStockLevelsPage },
    "/app/stock-movements": { title: "Stock Movements", render: renderStockMovementsPage },
    "/app/low-stock": { title: "Low Stock", render: renderLowStockPage },
    "/app/suppliers": { title: "Suppliers", render: renderSuppliersPage },
    "/app/purchase-orders": { title: "Purchase Orders", render: renderPurchaseOrdersPage },
    "/app/reorder": { title: "Reorder Management", render: renderReorderPage },
    "/app/reorder-management": { title: "Reorder Management", render: renderReorderPage },
    "/app/analytics": { title: "Analytics", render: renderAnalyticsPage },
    "/app/sales": { title: "Sales", render: renderSalesPage },
    "/app/orders": { title: "Orders", render: renderOrdersPage },
    "/app/mcp-tools": { title: "MCP Tools", render: () => renderMcpToolsPage(url.origin) },
    "/app/team": { title: "Team", render: () => renderTeamPage(workspace.name, workspace.role, appUser.email) },
    "/app/billing": { title: "Billing", render: renderBillingPage },
    "/app/settings": { title: "Settings", render: () => renderSettingsPage(workspace.name, workspace.orgId) },
  };
  const page = pageMap[pathname];
  if (page) {
    return html(
      renderAppShell({
        title: page.title,
        pathname,
        user: appUser,
        workspace,
        content: page.render(),
      }),
    );
  }

  // Known future nav route: show honest coming-soon placeholder.
  const navItem = findNavItem(pathname);
  if (navItem) {
    return html(
      renderAppShell({
        title: navItem.label,
        description: navItem.description,
        pathname,
        user: appUser,
        workspace,
        content: renderComingSoonPage(navItem),
      }),
    );
  }

  // Unknown app route.
  return html(
    renderAppShell({
      title: "Page not found",
      pathname,
      user: appUser,
      workspace,
      content: `<div class="card card-pad"><div class="page-eyebrow">Not found</div><h1 class="page-title" style="font-size:28px;">Page not found</h1><p class="page-description">This page does not exist in the Stockroom workspace.</p><div style="margin-top:16px;"><a class="btn btn-primary" href="/app/dashboard">Go to dashboard</a></div></div>`,
    }),
    404,
  );
}
