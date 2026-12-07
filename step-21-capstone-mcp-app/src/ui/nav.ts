export type NavItem = {
  label: string;
  href: string;
  icon: string;
  group: string;
  implemented?: boolean;
  description?: string;
};

export type NavGroup = { label: string; items: NavItem[] };

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { label: "Dashboard", href: "/app/dashboard", icon: "dashboard", group: "Overview", implemented: true, description: "Workspace overview" },
      { label: "Analytics", href: "/app/analytics", icon: "bar-chart", group: "Overview", implemented: true, description: "Inventory analytics" },
    ],
  },
  {
    label: "Sales",
    items: [
      { label: "Sales", href: "/app/sales", icon: "trending-up", group: "Sales", implemented: true, description: "Sales metrics from real orders" },
      { label: "Customer Orders", href: "/app/orders", icon: "shopping-cart", group: "Sales", implemented: true, description: "Create, track and ship customer orders" },
    ],
  },
  {
    label: "Inventory",
    items: [
      { label: "Products", href: "/app/products", icon: "box", group: "Inventory", implemented: true, description: "Catalog and product records" },
      { label: "Stock Levels", href: "/app/stock-levels", icon: "layers", group: "Inventory", implemented: true, description: "On-hand quantities by location" },
      { label: "Stock Movements", href: "/app/stock-movements", icon: "arrow-right-left", group: "Inventory", implemented: true, description: "Receipts, adjustments, and transfers" },
      { label: "Low Stock", href: "/app/low-stock", icon: "alert", group: "Inventory", implemented: true, description: "Items below reorder thresholds" },
    ],
  },
  {
    label: "Purchasing",
    items: [
      { label: "Suppliers", href: "/app/suppliers", icon: "users", group: "Purchasing", implemented: true, description: "Supplier records and terms" },
      { label: "Purchase Orders", href: "/app/purchase-orders", icon: "file-text", group: "Purchasing", implemented: true, description: "Create and track purchase orders" },
      { label: "Reorder", href: "/app/reorder", icon: "refresh", group: "Purchasing", implemented: true, description: "Review reorder candidates" },
    ],
  },
  {
    label: "AI & MCP",
    items: [
      { label: "AI Assistant", href: "/app/ai-assistant", icon: "bot", group: "AI & MCP", implemented: true, description: "Ask about your workspace data" },
      { label: "MCP Tools", href: "/app/mcp-tools", icon: "plug", group: "AI & MCP", implemented: true, description: "MCP endpoint, Claude connection and tools" },
    ],
  },
  {
    label: "Workspace",
    items: [
      { label: "Team", href: "/app/team", icon: "users", group: "Workspace", implemented: true, description: "Members and roles" },
      { label: "Billing", href: "/app/billing", icon: "file-text", group: "Workspace", implemented: true, description: "Plan, subscription and invoices" },
      { label: "Settings", href: "/app/settings", icon: "settings", group: "Workspace", implemented: true, description: "Workspace settings" },
    ],
  },
];

export function flattenNav(): NavItem[] { return allNavItems(); }

export function allNavItems(): NavItem[] {
  return NAV_GROUPS.flatMap((g) => g.items);
}

export function findNavItem(pathname: string): NavItem | undefined {
  const p = pathname.replace(/\/+$/, "") || "/";
  return allNavItems().find((i) => i.href === p);
}
