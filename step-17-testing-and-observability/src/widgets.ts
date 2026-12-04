import type { McpServer } from "@modelcontextprotocol/server";
import {
  registerAppResource,
  RESOURCE_MIME_TYPE,
} from "@modelcontextprotocol/ext-apps/server";
import { orderFormHtml, ordersTableHtml, salesChartHtml, taskStatusHtml } from "./widgets/generated";

export const WIDGET_URIS = {
  ordersTable: "ui://stockroom/orders-table.html",
  salesChart: "ui://stockroom/sales-chart.html",
  orderForm: "ui://stockroom/order-form.html",
  taskStatus: "ui://stockroom/task-status.html",
} as const;

export function registerWidgetResources(server: McpServer): void {
  registerAppResource(
    server,
    "Orders table",
    WIDGET_URIS.ordersTable,
    { description: "Interactive table of company orders with pagination." },
    async () => ({
      contents: [
        {
          uri: WIDGET_URIS.ordersTable,
          mimeType: RESOURCE_MIME_TYPE,
          text: ordersTableHtml,
        },
      ],
    }),
  );

  registerAppResource(
    server,
    "Sales chart",
    WIDGET_URIS.salesChart,
    { description: "Interactive bar chart of company sales totals." },
    async () => ({
      contents: [
        {
          uri: WIDGET_URIS.salesChart,
          mimeType: RESOURCE_MIME_TYPE,
          text: salesChartHtml,
        },
      ],
    }),
  );

  registerAppResource(
    server,
    "Order form",
    WIDGET_URIS.orderForm,
    { description: "Interactive form for creating a company order." },
    async () => ({
      contents: [
        {
          uri: WIDGET_URIS.orderForm,
          mimeType: RESOURCE_MIME_TYPE,
          text: orderFormHtml,
        },
      ],
    }),
  );

  registerAppResource(
    server,
    "Task status",
    WIDGET_URIS.taskStatus,
    { description: "Progress and result view for MCP Tasks backed by Cloudflare Workflows." },
    async () => ({
      contents: [
        {
          uri: WIDGET_URIS.taskStatus,
          mimeType: RESOURCE_MIME_TYPE,
          text: taskStatusHtml,
        },
      ],
    }),
  );
}
