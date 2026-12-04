import type { McpServer } from "@modelcontextprotocol/server";
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import { untrustedDataBlock } from "./security";
import { getTenantClient, forTenant, type DbEnv, type Queryable } from "./db/pg-client";
import {
  BUSINESS_QUESTIONS,
  answerBusinessQuestion,
  compareDesigns,
  describeSchema,
  insertOrder,
  listOrderFormData,
  listOrders,
  salesSummary,
  type SummaryGroup,
} from "./db/queries";
import { WIDGET_URIS } from "./widgets";
import type { TenantContext } from "./tenant";
import { checkWriteLimit, rateLimitError } from "./draft-tools";

type ToolResponse = {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

const NOT_FOUND = "Not found.";

function ok(summary: string, data: Record<string, unknown>): ToolResponse {
  const payload = data.result !== undefined ? data.result : data;
  const text = `${summary}\n${untrustedDataBlock("result", payload)}`;
  return { content: [{ type: "text", text }], structuredContent: data };
}

function fail(message: string): ToolResponse {
  return { content: [{ type: "text", text: message }], isError: true };
}

/** All business tools share this wrapper: one company per transaction. */
function withTenant(env: DbEnv, ctx: TenantContext) {
  return async <T>(fn: (tx: Queryable) => Promise<T>): Promise<T> => {
    const client = await getTenantClient(env, ctx.tier);
    return forTenant(client, ctx.orgId, fn);
  };
}

function errorText(error: unknown): ToolResponse {
  const code = error instanceof Error ? error.message : String(error);
  // Never include row values or a connection string in an error to the model.
  if (code === "PRODUCT_NOT_FOUND" || code === "CUSTOMER_NOT_FOUND") return fail(NOT_FOUND);
  return fail("The request could not be completed. Check the tool arguments and try again.");
}

export function registerBusinessTools(
  server: McpServer,
  ctx: TenantContext,
  env: DbEnv,
): void {
  const run = withTenant(env, ctx);

  server.registerTool(
    "describe_schema",
    {
      title: "Describe the sales schema",
      description:
        "List the tables, columns and types of the normalized sales database. Use this to explain the design, not to answer a business question. This tool never changes data.",
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      outputSchema: { result: z.array(z.record(z.string(), z.unknown())) },
    },
    async () => {
      try {
        const rows = await run((tx) => describeSchema(tx));
        return ok(`${rows.length} column(s).`, { result: rows });
      } catch (error) {
        return errorText(error);
      }
    },
  );

  server.registerTool(
    "answer_business_question",
    {
      title: "Answer a sales question",
      description:
        "Answer one of ten named sales questions with fixed, reviewed SQL scoped to your company. Does not accept SQL text. Use describe_schema only to explain the design.",
      inputSchema: {
        question: z.enum(BUSINESS_QUESTIONS).describe("The named business question."),
        limit: z.number().int().min(1).max(50).default(10).describe("Maximum rows, hard cap 50."),
        year: z.number().int().min(2000).max(2100).optional().describe("Year for monthly_revenue."),
        startDate: z.string().date().optional().describe("Start YYYY-MM-DD for orders_in_date_range."),
        endDate: z.string().date().optional().describe("End YYYY-MM-DD for orders_in_date_range."),
      },
      outputSchema: { result: z.array(z.record(z.string(), z.unknown())) },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ question, limit, year, startDate, endDate }) => {
      try {
        const rows = await run((tx) =>
          answerBusinessQuestion(tx, ctx.orgId, question, { limit, year, startDate, endDate }),
        );
        return ok(`${rows.length} row(s).`, { result: rows });
      } catch (error) {
        return errorText(error);
      }
    },
  );

  server.registerTool(
    "compare_designs",
    {
      title: "Compare flat and normalized designs",
      description:
        "Run best_customers against both the flat spreadsheet and the normalized tables, and show the anomalies the flat design causes. Never changes data.",
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      outputSchema: { result: z.record(z.string(), z.unknown()) },
    },
    async () => {
      try {
        const result = await run((tx) => compareDesigns(tx, ctx.orgId));
        return ok("Comparison complete.", { result });
      } catch (error) {
        return errorText(error);
      }
    },
  );

  registerAppTool(
    server,
    "list_orders",
    {
      title: "List orders",
      description:
        "Page through your company's orders, newest first, with optional date, customer and product filters. Returns a small page and a cursor for the next page. When the user wants to browse or inspect orders, this tool can render an interactive orders table widget. Use get_sales_summary for totals.",
      inputSchema: {
        startDate: z.string().date().optional().describe("Earliest order date YYYY-MM-DD."),
        endDate: z.string().date().optional().describe("Latest order date YYYY-MM-DD."),
        customerId: z.string().min(1).max(100).optional().describe("Filter by customer id."),
        productId: z.string().min(1).max(100).optional().describe("Filter by product id."),
        cursor: z.string().max(500).optional().describe("Cursor from a previous page."),
        limit: z.number().int().min(1).max(50).default(20).describe("Page size, hard cap 50."),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      _meta: { ui: { resourceUri: WIDGET_URIS.ordersTable } },
    },
    async (args) => {
      const limit = args.limit ?? 20;
      try {
        const page = await run((tx) =>
          listOrders(tx, ctx.orgId, {
            startDate: args.startDate,
            endDate: args.endDate,
            customerId: args.customerId,
            productId: args.productId,
            cursor: args.cursor,
            limit,
          }),
        );
        return ok(`${page.items.length} order(s) on this page.`, { result: page });
      } catch (error) {
        return errorText(error);
      }
    },
  );

  registerAppTool(
    server,
    "get_sales_summary",
    {
      title: "Get sales summary",
      description:
        "Return compact sales totals by month, product or customer for your company. When the user asks for sales trends, totals, charts, or a visual summary, this tool can render an interactive sales chart widget. Use list_orders when individual orders are needed.",
      inputSchema: {
        groupBy: z.enum(["month", "product", "customer"]).describe("How to group the totals."),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      _meta: { ui: { resourceUri: WIDGET_URIS.salesChart } },
    },
    async ({ groupBy }) => {
      try {
        const rows = await run((tx) => salesSummary(tx, ctx.orgId, groupBy as SummaryGroup));
        return ok(`${rows.length} summary row(s) grouped by ${groupBy}.`, { result: rows, groupBy });
      } catch (error) {
        return errorText(error);
      }
    },
  );

  registerAppTool(
    server,
    "create_order",
    {
      title: "Create an order",
      description:
        "Create or record an order for one of your company's customers. When the user wants to place/create an order and has not provided full details, call with no customerId/items to load the interactive order form widget. When customerId and items are provided, copies current product prices into the order items and writes everything in one transaction.",
      inputSchema: {
        customerId: z.string().min(1).max(100).optional().describe("Id of an existing customer in your company. Omit to load the order form."),
        items: z
          .array(
            z.object({
              productId: z.string().min(1).max(100).describe("Id of an existing product in your company."),
              quantity: z.number().int().min(1).max(10000),
            }),
          )
          .min(1)
          .max(50)
          .optional()
          .describe("Order lines. Omit to load the order form."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      _meta: { ui: { resourceUri: WIDGET_URIS.orderForm } },
    },
    async ({ customerId, items }) => {
      try {
        if (!customerId || !items || items.length === 0) {
          // Loading the form is a read, not a write: no rate-limit check.
          const formData = await run((tx) => listOrderFormData(tx, ctx.orgId));
          return ok("Order form ready.", { result: { mode: "form", ...formData } });
        }
        const limit = await checkWriteLimit(env, ctx);
        if (!limit.allowed) return rateLimitError(limit);
        const orderId = await run((tx) => insertOrder(tx, ctx.orgId, { customerId, items }));
        return ok(`Created order ${orderId}.`, { result: { orderId } });
      } catch (error) {
        return errorText(error);
      }
    },
  );

  registerAppTool(
    server,
    "get_dashboard_snapshot",
    {
      title: "Get dashboard snapshot",
      description:
        "Return a compact intent-driven dashboard snapshot for the signed-in company: key KPIs (revenue, orders, customers, top product/month) with live Neon data. Use when the user asks for a dashboard, overview, how are we doing, KPI snapshot, or executive summary. Renders a KPI card widget.",
      inputSchema: {
        month: z.string().regex(/^\d{4}-\d{2}$/).optional().describe("Optional YYYY-MM focus month for KPI context."),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      _meta: { ui: { resourceUri: WIDGET_URIS.kpiCard } },
    },
    async ({ month }) => {
      try {
        const [byMonth, byProduct, byCustomer] = await run(async (tx) => Promise.all([
          salesSummary(tx, ctx.orgId, "month" as SummaryGroup),
          salesSummary(tx, ctx.orgId, "product" as SummaryGroup),
          salesSummary(tx, ctx.orgId, "customer" as SummaryGroup),
        ]));
        const totalRevenue = byMonth.reduce((sum, r: any) => sum + Number(r.revenue ?? 0), 0);
        const totalOrders = byMonth.reduce((sum, r: any) => sum + Number(r.order_count ?? r.orders ?? 0), 0);
        const topProduct = byProduct[0] as any;
        const topMonth = byMonth[byMonth.length - 1] as any;
        const focus = month ? byMonth.find((r: any) => String(r.label ?? r.month ?? "").startsWith(month)) as any : topMonth;
        const kpis = [
          { label: "Total revenue", value: totalRevenue.toFixed(2), tone: "neutral" },
          { label: "Orders", value: String(totalOrders || byMonth.length), tone: "neutral" },
          { label: "Customers", value: String(byCustomer.length), tone: "neutral" },
          { label: "Top product", value: String(topProduct?.label ?? topProduct?.product_name ?? "?"), tone: "good" },
          { label: focus ? `Revenue ${String(focus.label ?? focus.month ?? month ?? "latest")}` : "Latest month", value: Number(focus?.revenue ?? 0).toFixed(2), tone: "neutral" },
        ];
        return ok("Dashboard snapshot ready.", { title: "Sales dashboard snapshot", subtitle: month ? `Focus: ${month}` : "Company-scoped live KPIs", kpis, result: { byMonth, byProduct: byProduct.slice(0,5), byCustomer: byCustomer.slice(0,5) } });
      } catch (error) {
        return errorText(error);
      }
    },
  );
}
