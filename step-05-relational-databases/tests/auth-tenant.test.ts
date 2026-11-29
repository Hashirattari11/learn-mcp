import { env } from "cloudflare:workers";
import {
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createAuth, type AuthEnv } from "../src/auth";
import { migrateAuthDatabase } from "../src/db/migrate";
import worker from "../src/index";
import { resolveTenant } from "../src/tenant";

const testEnv = env as unknown as AuthEnv;

describe("Step 04 foundation preserved in Step 05", () => {
  it("keeps D1 auth and company membership intact", async () => {
    await migrateAuthDatabase(testEnv);
    const auth = createAuth(testEnv);
    const response = await auth.handler(
      new Request("http://localhost:8787/api/auth/sign-up/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "step05@example.test",
          name: "Step Five",
          password: "Passw0rd!Step05",
        }),
      }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { user?: { id?: string } };
    const tenant = await resolveTenant(testEnv.DB, body.user?.id ?? "");
    expect(tenant).not.toBeNull();
    expect(tenant?.role).toBe("admin");
  });

  it("still challenges unauthenticated MCP requests", async () => {
    const ctx = createExecutionContext();
    const response = await worker.fetch(
      new Request("http://localhost:8787/mcp", {
        method: "POST",
        headers: {
          host: "localhost:8787",
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2026-07-28",
          "mcp-method": "tools/list",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      }),
      testEnv as unknown as Env,
      ctx,
    );
    await waitOnExecutionContext(ctx);
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("resource_metadata");
  });
});
