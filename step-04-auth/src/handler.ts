import { createMcpHandler } from "agents/mcp/server";
import { env } from "cloudflare:workers";
import { setResourcesNotifier } from "./notifications";
import { createServer } from "./server";
import type { TenantContext } from "./tenant";

/**
 * The handler is created once so notifications reach open listen streams.
 * The server factory runs for each request and receives the tenant context
 * carried in the verified access token's AuthInfo.extra.
 */
export const handler = createMcpHandler(
  (requestContext) => {
    const tenant = requestContext?.authInfo?.extra?.tenant as TenantContext | undefined;
    if (tenant === undefined || !tenant.orgId || !tenant.userId) {
      throw new Error("Unauthenticated MCP request: missing verified tenant context");
    }
    return createServer(tenant, (env as unknown as { DB: D1Database }).DB);
  },
  { legacy: "reject" },
);

setResourcesNotifier(() => handler.notify.resourcesChanged());
