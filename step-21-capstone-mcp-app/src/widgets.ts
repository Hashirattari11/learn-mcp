import type { McpServer } from "@modelcontextprotocol/server";
import {
  registerAppResource,
  RESOURCE_MIME_TYPE,
} from "@modelcontextprotocol/ext-apps/server";
import { kpiCardHtml, orderFormHtml, ordersTableHtml, planUsageHtml, reportHtml, salesChartHtml, taskStatusHtml, productsTableHtml, stockLevelsHtml, reorderFormHtml, purchaseOrderCardHtml, kpiDashboardHtml } from "./widgets/generated";

export const WIDGET_URIS = {
  ordersTable: "ui://stockroom/orders-table.html",
  salesChart: "ui://stockroom/sales-chart.html",
  orderForm: "ui://stockroom/order-form.html",
  taskStatus: "ui://stockroom/task-status.html",
  kpiCard: "ui://stockroom/kpi-card.html",
  report: "ui://stockroom/report.html",
  planUsage: "ui://stockroom/plan-usage.html",
  productsTable: "ui://stockroom/products-table.html",
  stockLevels: "ui://stockroom/stock-levels.html",
  reorderForm: "ui://stockroom/reorder-form.html",
  purchaseOrderCard: "ui://stockroom/purchase-order-card.html",
  kpiDashboard: "ui://stockroom/kpi-dashboard.html",
} as const;

function reg(server: McpServer, name: string, uri: string, description: string, html: string) {
  registerAppResource(server, name, uri, { description }, async () => ({
    contents: [{ uri, mimeType: RESOURCE_MIME_TYPE, text: html }],
  }));
}

export function registerWidgetResources(server: McpServer): void {
  reg(server, "Orders table", WIDGET_URIS.ordersTable, "Interactive table of company orders with pagination.", ordersTableHtml);
  reg(server, "Sales chart", WIDGET_URIS.salesChart, "Interactive bar chart of company sales totals.", salesChartHtml);
  reg(server, "Order form", WIDGET_URIS.orderForm, "Interactive form for creating a company order.", orderFormHtml);
  reg(server, "Task status", WIDGET_URIS.taskStatus, "Progress and result view for MCP Tasks backed by Cloudflare Workflows.", taskStatusHtml);
  reg(server, "KPI card", WIDGET_URIS.kpiCard, "KPI summary cards for intent-driven dashboard snapshots (revenue, orders, customers, trends).", kpiCardHtml);
  reg(server, "Report", WIDGET_URIS.report, "Narrative report widget for monthly reviews, workflow reports, and status summaries.", reportHtml);
  reg(server, "Plan and usage", WIDGET_URIS.planUsage, "Company billing plan, monthly usage, remaining allowance, and upgrade link.", planUsageHtml);
  // Phase 6 Stockroom Inventory widgets
  reg(server, "Products table", WIDGET_URIS.productsTable, "Interactive table of inventory products with search/filter. Use for product lookup and catalog browsing.", productsTableHtml);
  reg(server, "Stock levels", WIDGET_URIS.stockLevels, "Interactive stock levels view showing on-hand quantities, reorder points, and low-stock status.", stockLevelsHtml);
  reg(server, "Reorder form", WIDGET_URIS.reorderForm, "Reorder form for low-stock products that creates a draft purchase order after explicit user submission.", reorderFormHtml);
  reg(server, "Purchase order card", WIDGET_URIS.purchaseOrderCard, "Purchase order detail card with line items, server-calculated totals, and confirmed status transitions.", purchaseOrderCardHtml);
  reg(server, "Inventory dashboard", WIDGET_URIS.kpiDashboard, "Inventory KPI dashboard showing authorized real counts for products, low stock, purchase orders, and recent movements.", kpiDashboardHtml);
}
