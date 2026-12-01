import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { getTenantClient, forTenant, type DbEnv, type Queryable } from "./db/pg-client";
import {
  BUSINESS_QUESTIONS,
  answerBusinessQuestion,
  compareDesigns,
  describeSchema,
  insertOrder,
  listOrders,
  salesSummary,
  type SummaryGroup,
} from "./db/queries";
import type { TenantContext } from "./tenant";

type ToolResponse = {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

const NOT_FOUND = "Not found.";

function ok(summary: string, data: Record<string, unknown>): ToolResponse {
  const payload = data.result !== undefined ? data.result : data;
  const detail = JSON.stringify(payload, null, 2);
  const text = detail && detail !== "{}" && detail !== "[]" ? `${summary}\n${detail}` : summary;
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

  server.registerTool(
    "list_orders",
    {
      title: "List orders",
      description:
        "Page through your company's orders, newest first, with optional date, customer and product filters. Returns a small page and a cursor for the next page. Use get_sales_summary for totals.",
      inputSchema: {
        startDate: z.string().date().optional().describe("Earliest order date YYYY-MM-DD."),
        endDate: z.string().date().optional().describe("Latest order date YYYY-MM-DD."),
        customerId: z.string().min(1).max(100).optional().describe("Filter by customer id."),
        productId: z.string().min(1).max(100).optional().describe("Filter by product id."),
        cursor: z.string().max(500).optional().describe("Cursor from a previous page."),
        limit: z.number().int().min(1).max(50).default(20).describe("Page size, hard cap 50."),
      },
      outputSchema: {
        result: z.object({
          items: z.array(z.record(z.string(), z.unknown())),
          nextCursor: z.string().nullable(),
        }),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ startDate, endDate, customerId, productId, cursor, limit }) => {
      try {
        const page = await run((tx) =>
          listOrders(tx, ctx.orgId, { startDate, endDate, customerId, productId, cursor, limit }),
        );
        return ok(`${page.items.length} order(s) on this page.`, { result: page });
      } catch (error) {
        return errorText(error);
      }
    },
  );

  server.registerTool(
    "get_sales_summary",
    {
      title: "Sales summary",
      description:
        "Return compact sales totals by month, product or customer for your company. Use list_orders when individual orders are needed.",
      inputSchema: {
        groupBy: z.enum(["month", "product", "customer"]).describe("How to group the totals."),
      },
      outputSchema: { result: z.array(z.record(z.string(), z.unknown())) },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ groupBy }) => {
      try {
        const rows = await run((tx) => salesSummary(tx, ctx.orgId, groupBy as SummaryGroup));
        return ok(`${rows.length} summary row(s).`, { result: rows });
      } catch (error) {
        return errorText(error);
      }
    },
  );

  server.registerTool(
    "create_order",
    {
      title: "Create an order",
      description:
        "Record a new order for one of your company's customers. Copies current product prices into the order items and writes everything in one transaction. Use list_orders to check the result.",
      inputSchema: {
        customerId: z.string().min(1).max(100).describe("Id of an existing customer in your company."),
        items: z
          .array(
            z.object({
              productId: z.string().min(1).max(100).describe("Id of an existing product in your company."),
              quantity: z.number().int().min(1).max(10000),
            }),
          )
          .min(1)
          .max(50)
          .describe("Order lines. Each quantity must be a positive whole number."),
      },
      outputSchema: { result: z.object({ orderId: z.string() }) },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ customerId, items }) => {
      try {
        const orderId = await run((tx) => insertOrder(tx, ctx.orgId, { customerId, items }));
        return ok(`Created order ${orderId}.`, { result: { orderId } });
      } catch (error) {
        return errorText(error);
      }
    },
  );
}
