import { McpServer } from "@modelcontextprotocol/server";
import { registerBusinessTools } from "./business-tools";
import { registerDraftTools } from "./draft-tools";
import { registerCompanyTools } from "./company-tools";
import { registerImportTools } from "./import-tools";
import { registerSearchTools } from "./search-tools";
import { registerSkills } from "./skills";
import { registerWidgetResources } from "./widgets";
import { registerWorkflowTools } from "./workflow-tools";
import { registerEventTools } from "./events-tools";
import { instrumentServer } from "./observability";
import type { DbEnv } from "./db/pg-client";
import type { TenantContext } from "./tenant";

/** A fresh server per request, scoped to the company from the verified token. */
export function createServer(ctx: TenantContext, env: DbEnv): McpServer {
  const server = new McpServer(
    { name: "stockroom-step-17", version: "1.0.0" },
    {
      instructions:
        "This signed-in server works with your company's sales data on Neon, serves Skills over MCP, and keeps per-user state in Durable Objects (step 11). It also supports the MCP Events extension (io.modelcontextprotocol/events): order.created and sales.threshold_reached events are emitted when data changes, subscriptions live in each user's Durable Object, and events are published through a Queue (step 12) so a slow client never blocks a tool call. Every event carries a unique ID so duplicate deliveries are harmless. A list_recent_events fallback tool returns recent events for clients without the Events extension. Runtime membership/role is re-checked before consequential actions. The Durable Object is named from your verified company and user, never from tool input.",
    },
  );

  instrumentServer(server, { userId: ctx.userId, orgId: ctx.orgId });
  registerWidgetResources(server);
  registerSkills(server, ctx, env);
  registerBusinessTools(server, ctx, env);
  registerDraftTools(server, ctx, env);
  registerImportTools(server, ctx, env);
  registerWorkflowTools(server, ctx, env);
  registerSearchTools(server, ctx, env);
  registerCompanyTools(server, ctx, env);
  registerEventTools(server, env, ctx);
  return server;
}