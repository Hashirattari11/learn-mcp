import { McpServer } from "@modelcontextprotocol/server";
import { registerBusinessTools } from "./business-tools";
import type { Sql } from "./db/client";
import type { TenantContext } from "./tenant";

/** A fresh server per request, scoped to the company from the verified token. */
export function createServer(ctx: TenantContext, sql: Sql): McpServer {
  const server = new McpServer(
    { name: "stockroom-step-05", version: "1.0.0" },
    {
      instructions:
        "This signed-in server answers questions about your company's sales data in Neon Postgres. Use answer_business_question for business questions, describe_schema to explain the design, and compare_designs to show spreadsheet anomalies. It never accepts SQL from the model.",
    },
  );

  registerBusinessTools(server, ctx, sql);
  return server;
}
