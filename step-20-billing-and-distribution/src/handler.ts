import { createMcpHandler } from "agents/mcp/server";
import { env } from "cloudflare:workers";
import type { DbEnv } from "./db/pg-client";
import { createServer } from "./server";
import type { TenantContext } from "./tenant";

/** One handler for the Worker; a fresh server is built for every request. */
export const handler = createMcpHandler((requestContext) => {
  const tenant = requestContext?.authInfo?.extra?.tenant as TenantContext | undefined;
  if (tenant === undefined || !tenant.orgId || !tenant.userId) {
    throw new Error("Unauthenticated MCP request: missing verified tenant context");
  }
  return createServer(tenant, env as unknown as DbEnv);
});
