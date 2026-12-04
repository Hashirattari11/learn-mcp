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
import { registerBillingTools } from "./billing-tools";
import { instrumentServer } from "./observability";
import type { DbEnv } from "./db/pg-client";
import type { TenantContext } from "./tenant";
import { checkAndCountToolCall, billingBlockedResult } from "./billing";

/** A fresh server per request, scoped to the company from the verified token. */
export function createServer(ctx: TenantContext, env: DbEnv): McpServer {
  const server = new McpServer(
    { name: "stockroom-step-20", version: "1.0.0" },
    {
      instructions:
        "This signed-in server works with your company's sales data on Neon, serves Skills over MCP, and keeps per-user state in Durable Objects. It enforces per-company billing plans and monthly usage limits on every tool call (Stripe test mode). Use get_my_plan to see plan/usage and upgrade_plan to get a Stripe Checkout link. Every tool call is metered server-side; limits cannot be bypassed by direct tool calls. Runtime membership/role is re-checked before consequential actions. Durable Objects are named from verified tenant identity, never from tool input.",
    },
  );

  // Central billing/usage gate: every MCP tool call is counted and checked.
  const originalRegisterTool = (server as any).registerTool.bind(server);
  (server as any).registerTool = (name: string, config: any, handler: any) => {
    const wrapped = async (...args: any[]) => {
      const gate = await checkAndCountToolCall(env, ctx, name);
      if (!gate.allowed) return billingBlockedResult(gate);
      return handler(...args);
    };
    return originalRegisterTool(name, config, wrapped);
  };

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
  registerBillingTools(server, ctx, env);
  return server;
}
