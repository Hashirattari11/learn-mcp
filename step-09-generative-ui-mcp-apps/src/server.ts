import { McpServer } from "@modelcontextprotocol/server";
import { registerBusinessTools } from "./business-tools";
import { registerCompanyTools } from "./company-tools";
import { registerSearchTools } from "./search-tools";
import { registerWidgetResources } from "./widgets";
import type { DbEnv } from "./db/pg-client";
import type { TenantContext } from "./tenant";

/** A fresh server per request, scoped to the company from the verified token. */
export function createServer(ctx: TenantContext, env: DbEnv): McpServer {
  const server = new McpServer(
    { name: "stockroom-step-09", version: "1.0.0" },
    {
      instructions:
        "This signed-in server works with your company's sales data and policy documents on Neon. list_orders pages through orders and can render an interactive orders table widget. get_sales_summary gives compact totals and can render an interactive sales chart widget. create_order records a new order transactionally and has an order-entry form widget that can call the tool. search_sales_policy finds relevant policy passages by meaning and cites document/line or abstains when evidence is insufficient. find_products finds products by meaning. add_policy_document is admin-only and ingests a policy document. All queries run inside one-company-per-transaction row-level security. Company tools cover the companies you belong to, their settings and their members.",
    },
  );

  registerWidgetResources(server);
  registerBusinessTools(server, ctx, env);
  registerSearchTools(server, ctx, env);
  registerCompanyTools(server, ctx, env);
  return server;
}
