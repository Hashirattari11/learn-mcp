import { createAuth, getAuthDb, type AuthEnv } from "./auth";
import { resolveTenant, type TenantContext } from "./tenant";
import { renderAccessDeniedPage, renderAppShell, renderComingSoonPage, type AppUser, type AppWorkspace } from "./ui/app-shell";
import { findNavItem } from "./ui/nav";
import { renderDashboardContent, type DashboardData } from "./ui/dashboard-page";
import { getInventoryDashboardSummary } from "./inventory-service";
import type { DbEnv } from "./db/pg-client";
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

async function loadDashboardData(env: DbEnv, tenant: TenantContext): Promise<DashboardData> {
  try {
    const summary = await getInventoryDashboardSummary(env, tenant, { movementLimit: 5 });
    return {
      connected: true,
      products: summary.productsCount,
      lowStock: summary.lowStockCount,
      suppliers: summary.suppliersCount,
      openPurchaseOrders: summary.openPurchaseOrdersCount,
      recentMovements: (summary.recentMovements as any[]).map((r) => ({
        id: String(r.movement_id ?? ""),
        product: String(r.name ?? r.product_id ?? "Unknown product"),
        type: String(r.movement_type),
        quantity: Number(r.quantity),
        created_at: new Date(r.occurred_at ?? r.created_at ?? Date.now()).toISOString(),
      })),
      lowStockItems: (summary.lowStock as any[]).map((r) => ({
        name: String(r.name),
        sku: String(r.sku),
        on_hand: Number(r.on_hand),
        reorder_point: Number(r.reorder_point),
      })),
      recentPurchaseOrders: (summary.recentPurchaseOrders as any[]).map((r) => ({
        po_number: String(r.po_number),
        supplier: String(r.supplier ?? "-"),
        status: String(r.status),
        total: (Number(r.total_cents) / 100).toFixed(2),
      })),
    };
  } catch {
    return { connected: false, error: "database connection unavailable" };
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

  // The standalone assistant page was merged into the floating chat widget.
  if (pathname === "/app/ai-assistant") {
    return redirect("/app/dashboard", 302);
  }

  if (pathname === "/app/dashboard") {
    const data = await loadDashboardData(authEnv, tenant);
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
