import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Sql } from "./db/client";
import {
  BUSINESS_QUESTIONS,
  answerBusinessQuestion,
  compareDesigns,
  describeSchema,
} from "./db/queries";
import type { TenantContext } from "./tenant";

type ToolResponse = {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

function ok(summary: string, data: Record<string, unknown>): ToolResponse {
  return { content: [{ type: "text", text: summary }], structuredContent: data };
}

function fail(message: string): ToolResponse {
  return { content: [{ type: "text", text: message }], isError: true };
}

async function run(
  operation: () => Promise<Record<string, unknown>[] | Record<string, unknown>>,
  failure: string,
): Promise<ToolResponse> {
  try {
    const data = await operation();
    const rows = Array.isArray(data) ? data : [data];
    return ok(`${rows.length} result row(s).`, { result: data });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return fail(`${failure} ${detail}`);
  }
}

export function registerBusinessTools(
  server: McpServer,
  ctx: TenantContext,
  sql: Sql,
): void {
  server.registerTool(
    "describe_schema",
    {
      title: "Describe the sales schema",
      description:
        "List the tables, columns and types of the normalized sales database. Use this to explain the design, not to answer a business question. This tool never changes data.",
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      outputSchema: { result: z.array(z.record(z.string(), z.unknown())) },
    },
    async () => run(() => describeSchema(sql), "Could not describe the schema."),
  );

  server.registerTool(
    "answer_business_question",
    {
      title: "Answer a sales question",
      description:
        "Answer one of ten named sales questions with fixed, reviewed SQL scoped to your company, for example monthly_revenue or top_products. Does not accept SQL text. Use describe_schema only to explain the design.",
      inputSchema: {
        question: z
          .enum(BUSINESS_QUESTIONS)
          .describe("The named business question to answer."),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .default(10)
          .describe("Maximum result rows. Hard cap 50."),
        year: z
          .number()
          .int()
          .min(2000)
          .max(2100)
          .optional()
          .describe("Year for monthly_revenue. Defaults to 2026."),
        startDate: z
          .string()
          .date()
          .optional()
          .describe("Start date YYYY-MM-DD for orders_in_date_range."),
        endDate: z
          .string()
          .date()
          .optional()
          .describe("End date YYYY-MM-DD for orders_in_date_range."),
      },
      outputSchema: { result: z.array(z.record(z.string(), z.unknown())) },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ question, limit, year, startDate, endDate }) =>
      run(
        () => answerBusinessQuestion(sql, ctx.orgId, question, { limit, year, startDate, endDate }),
        `Could not answer ${question}.`,
      ),
  );

  server.registerTool(
    "compare_designs",
    {
      title: "Compare flat and normalized designs",
      description:
        "Run the best_customers question against both the original flat spreadsheet and the normalized tables, and show the anomalies the flat design causes. Use this when asked why the spreadsheet gave a customer two cities. This tool never changes data.",
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      outputSchema: { result: z.record(z.string(), z.unknown()) },
    },
    async () =>
      run(async () => ({ ...(await compareDesigns(sql, ctx.orgId)) }), "Could not compare designs."),
  );
}
