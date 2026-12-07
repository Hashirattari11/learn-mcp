import { describe, expect, it } from "vitest";
import { NAV_GROUPS, findNavItem, flattenNav } from "../src/ui/nav";
import { renderAccessDeniedPage, renderAppShell, renderComingSoonPage } from "../src/ui/app-shell";
import { renderDashboardContent } from "../src/ui/dashboard-page";
import { handleAppRequest } from "../src/app-handler";

const user = { id: "u1", name: "Ada Lovelace", email: "ada@example.com" };
const workspace = { orgId: "org_1", role: "owner", name: "Acme Hardware" };

describe("Phase 3 navigation", () => {
  it("defines the required groups and dashboard destination", () => {
    const labels = NAV_GROUPS.map((g) => g.label);
    expect(labels).toEqual(["Overview", "Sales", "Inventory", "Purchasing", "AI & MCP", "Workspace"]);
    const dashboard = findNavItem("/app/dashboard");
    expect(dashboard?.implemented).toBe(true);
    expect(dashboard?.label).toBe("Dashboard");
  });

  it("marks implemented pages and keeps routes resolvable", () => {
    const items = flattenNav();
    expect(items.length).toBeGreaterThan(5);
    const implemented = ["/app/dashboard","/app/analytics","/app/sales","/app/orders","/app/products","/app/stock-levels","/app/stock-movements","/app/low-stock","/app/suppliers","/app/purchase-orders","/app/reorder","/app/ai-assistant","/app/mcp-tools","/app/team","/app/billing","/app/settings"];
    for (const href of implemented) {
      const item = findNavItem(href);
      expect(item, href).toBeTruthy();
      expect(item?.implemented).toBe(true);
    }
  });
});

describe("Phase 3 shell", () => {
  it("renders sidebar, topbar, search, workspace, menus, and sign-out", () => {
    const html = renderAppShell({
      title: "Dashboard",
      pathname: "/app/dashboard",
      user,
      workspace,
      content: "<div>CONTENT</div>",
    });
    expect(html).toContain("Stockroom");
    expect(html).toContain("Dashboard");
    expect(html).toContain("Global search (coming soon)");
    expect(html).toContain("Acme Hardware");
    expect(html).toContain("Notifications");
    expect(html).toContain("No notifications yet");
    expect(html).toContain("Help");
    expect(html).toContain("Sign out");
    expect(html).toContain("Ada Lovelace");
    expect(html).toContain("CONTENT");
    expect(html).toContain('href="/app/products"');
    expect(html).toContain("Stockroom Assistant");
    expect(html).toContain('id="chatFab"');
    expect(html).toContain('href="/app/ai-assistant"');
  });

  it("renders coming-soon placeholder without fake actions", () => {
    const item = { label: "Example", href: "/app/example", icon: "box", group: "Inventory", description: "Example placeholder" } as any;
    const html = renderComingSoonPage(item);
    expect(html).toContain("Example is coming soon");
    expect(html).toContain("Coming soon");
    expect(html).toContain("no sample data or actions are shown here");
    expect(html).not.toContain("Create product");
    expect(html).not.toContain("SKU-001");
  });

  it("renders access denied state", () => {
    const html = renderAccessDeniedPage(user);
    expect(html).toContain("No authorized workspace");
    expect(html).toContain("ada@example.com");
    expect(html).toContain("Sign out");
  });
});

describe("Phase 3 dashboard", () => {
  it("shows honest empty/unavailable states when live data is unavailable", () => {
    const html = renderDashboardContent(workspace, { connected: false, error: "database connection unavailable" });
    expect(html).toContain("Live data unavailable");
    expect(html).toContain("No sample metrics are shown");
    expect(html).toContain("No stock movements recorded yet");
    expect(html).toContain("No low-stock items");
    expect(html).toContain("No purchase orders yet");
    expect(html).toContain("No recent activity");
    expect(html).not.toContain("$1,234");
  });

  it("renders live data when provided", () => {
    const html = renderDashboardContent(workspace, {
      connected: true,
      products: 12,
      lowStock: 2,
      suppliers: 5,
      openPurchaseOrders: 3,
      recentMovements: [{ id: "m1", product: "Widget A", type: "receive", quantity: 10, created_at: "2026-12-01T10:00:00Z" }],
      lowStockItems: [{ name: "Widget A", sku: "W-001", on_hand: 2, reorder_point: 5 }],
      recentPurchaseOrders: [{ po_number: "PO-1001", supplier: "Acme Supply", status: "submitted", total: "120.00" }],
    });
    expect(html).toContain("Showing live inventory summary");
    expect(html).toContain(">12<");
    expect(html).toContain("Widget A");
    expect(html).toContain("PO-1001");
    expect(html).toContain("submitted");
  });
});

describe("Phase 3 app route guards", () => {
  function makeAuth(session: any) {
    return { api: { getSession: async () => session } } as any;
  }
  function makeAuthDb(first: (sql: string) => any) {
    return {
      prepare: (sql: string) => ({
        bind: (..._args: any[]) => ({ first: async () => first(sql) }),
        first: async () => first(sql),
      }),
      batch: async () => [],
      __pool: {},
    };
  }
  const env = { __testAuthDb: makeAuthDb(() => null) } as any;

  it("redirects unauthenticated users to sign-in", async () => {
    const req = new Request("https://example.com/app/dashboard");
    const res = await handleAppRequest(req, env, makeAuth(null));
    expect(res?.status).toBe(302);
    expect(res?.headers.get("location")).toContain("/sign-in?next=");
  });

  it("returns access state when user has no organization membership", async () => {
    const req = new Request("https://example.com/app/dashboard");
    const res = await handleAppRequest(req, env, makeAuth({ user: { id: "u1", email: "ada@example.com", name: "Ada" } }));
    expect(res?.status).toBe(403);
    const body = await res!.text();
    expect(body).toContain("No authorized workspace");
  });

  it("redirects /app to /app/dashboard for authorized users", async () => {
    const envWithOrg = {
      __testAuthDb: makeAuthDb((sql: string) => {
        if (sql.includes('FROM "member"')) return { orgId: "org_1", role: "owner" };
        if (sql.includes('FROM "organization"')) return { name: "Acme Hardware" };
        return null;
      }),
    } as any;
    const req = new Request("https://example.com/app");
    const res = await handleAppRequest(req, envWithOrg, makeAuth({ user: { id: "u1", email: "ada@example.com", name: "Ada" } }));
    expect(res?.status).toBe(302);
    expect(res?.headers.get("location")).toBe("/app/dashboard");
  });
});
