import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { handler } from "../src/handler";
import type { TenantContext } from "../src/tenant";

const runtimeEnv = env as unknown as { NEON_URL?: string; SEED_ORG_ID?: string };
const hasNeon = typeof runtimeEnv.NEON_URL === "string" && runtimeEnv.NEON_URL.length > 0;

function toolCall(tool: string, args: Record<string, unknown>, id: number): Request {
  const headers: Record<string, string> = {
    host: "localhost:8787",
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "mcp-protocol-version": "2026-07-28",
    "mcp-method": "tools/call",
    "mcp-name": tool,
  };
  return new Request("http://localhost:8787/mcp", {
    method: "POST",
    headers,
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: {
        name: tool,
        arguments: args,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientInfo": { name: "step-05-live", version: "1.0.0" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });
}

async function callLive(tenant: TenantContext, tool: string, args: Record<string, unknown>, id: number) {
  const response = await handler.fetch(toolCall(tool, args, id), {
    authInfo: { token: "test", clientId: "test", scopes: ["mcp:read"], extra: { tenant } },
  });
  const contentType = response.headers.get("content-type") ?? "";
  const body = await response.text();
  if (contentType.includes("application/json")) return JSON.parse(body);
  const lines = body.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim());
  return JSON.parse(lines.at(-1) ?? "{}");
}

describe.skipIf(!hasNeon)("live Neon-backed business tools", () => {
  const tenant: TenantContext = {
    orgId: runtimeEnv.SEED_ORG_ID ?? "org_demo",
    userId: "user_live_test",
    role: "admin",
  };

  it("describes the real schema", async () => {
    const payload = await callLive(tenant, "describe_schema", {}, 1);
    expect(payload.error).toBeUndefined();
    const rows = payload.result?.structuredContent?.result as Array<{ table: string }>;
    expect(rows.map((row) => row.table)).toContain("order_items");
  });

  it("answers monthly revenue from Neon", async () => {
    const payload = await callLive(tenant, "answer_business_question", { question: "monthly_revenue" }, 2);
    expect(payload.error).toBeUndefined();
    const rows = payload.result?.structuredContent?.result as Array<{ month: string; revenue: string }>;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]?.month).toMatch(/^\d{4}-\d{2}$/);
  });

  it("compares the flat and normalized designs", async () => {
    const payload = await callLive(tenant, "compare_designs", {}, 3);
    expect(payload.error).toBeUndefined();
    const result = payload.result?.structuredContent?.result as { anomaly: string };
    expect(result.anomaly).toContain("city");
  });
});
