import { createMcpHandler } from "agents/mcp/server";
import { describe, expect, it } from "vitest";
import type { Sql } from "../src/db/client";
import { createServer } from "../src/server";
import { BUSINESS_QUESTIONS } from "../src/db/queries";
import type { TenantContext } from "../src/tenant";

const tenant: TenantContext = { orgId: "org_A", userId: "user_1", role: "admin" };
const fakeSql = (async () => [{ ok: 1 }]) as Sql;

// Use a handler whose factory injects a fake Sql, so no Neon connection is
// needed to inspect the tool surface.
const testHandler = createMcpHandler(() => createServer(tenant, fakeSql));

function rpc(method: string, params: Record<string, unknown>, id: number): Request {
  const headers: Record<string, string> = {
    host: "localhost:8787",
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "mcp-protocol-version": "2026-07-28",
    "mcp-method": method,
  };
  if (method === "tools/call" && typeof params.name === "string") {
    headers["mcp-name"] = params.name as string;
  }
  return new Request("http://localhost:8787/mcp", {
    method: "POST",
    headers,
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method,
      params: {
        ...params,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientInfo": { name: "step-05-tests", version: "1.0.0" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });
}

async function call(method: string, params: Record<string, unknown>, id: number) {
  const response = await testHandler.fetch(rpc(method, params, id), {
    authInfo: {
      token: "test-token",
      clientId: "test-client",
      scopes: ["mcp:read"],
      extra: { tenant },
    },
  });
  const contentType = response.headers.get("content-type") ?? "";
  const body = await response.text();
  if (contentType.includes("application/json")) return JSON.parse(body);
  const data = body
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim());
  return JSON.parse(data.at(-1) ?? "{}");
}

describe("Step 05 business tools", () => {
  it("exposes three read-only tools", async () => {
    const payload = await call("tools/list", {}, 1);
    const tools = payload.result?.tools ?? [];
    expect(tools.map((tool: { name: string }) => tool.name)).toEqual([
      "describe_schema",
      "answer_business_question",
      "compare_designs",
    ]);
    for (const tool of tools) {
      expect(tool.annotations.readOnlyHint).toBe(true);
      expect(tool.annotations.destructiveHint).toBe(false);
      expect(tool.title).toBeTruthy();
    }
  });

  it("offers exactly the ten named questions through an enum", async () => {
    const payload = await call("tools/list", {}, 2);
    const tool = payload.result.tools.find(
      (item: { name: string }) => item.name === "answer_business_question",
    );
    const values = tool.inputSchema.properties.question.enum as string[];
    expect(values).toEqual([...BUSINESS_QUESTIONS]);
    expect(values).not.toContain("run_arbitrary_sql");
  });

  it("answers a question through the tool surface", async () => {
    const payload = await call(
      "tools/call",
      { name: "answer_business_question", arguments: { question: "monthly_revenue", limit: 5 } },
      3,
    );
    expect(payload.error).toBeUndefined();
    expect(payload.result.structuredContent.result).toBeDefined();
  });
});
