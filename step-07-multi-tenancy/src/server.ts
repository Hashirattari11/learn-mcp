import { McpServer } from "@modelcontextprotocol/server";
import { registerBusinessTools } from "./business-tools";
import { registerCompanyTools } from "./company-tools";
import type { DbEnv } from "./db/pg-client";
import type { TenantContext } from "./tenant";

/** A fresh server per request, scoped to the company from the verified token. */
export function createServer(ctx: TenantContext, env: DbEnv): McpServer {
  const server = new McpServer(
    { name: "stockroom-step-07", version: "1.0.0" },
    {
      instructions:
        "This signed-in server works with your company's sales data on Neon. list_orders pages through orders, get_sales_summary gives totals, and create_order records a new order transactionally. All queries run inside one-company-per-transaction row-level security. Company tools cover the companies you belong to, their settings and their members.",
    },
  );

  registerBusinessTools(server, ctx, env);
  registerCompanyTools(server, ctx, env);
  return server;
}
