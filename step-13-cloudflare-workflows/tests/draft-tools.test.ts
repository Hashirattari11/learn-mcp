import { describe, expect, it } from "vitest";
import { handler } from "../src/handler";
import type { TenantContext } from "../src/tenant";

function toolRequest(tool: string, args: Record<string, unknown>, tenant: TenantContext, id: number) {
  return new Request("http://localhost:8787/mcp", {
    method: "POST",
    headers: {
      host: "localhost:8787",
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2026-07-28",
      "mcp-method": "tools/call",
      "mcp-name": tool,
    },
    body: JSON.stringify({
      jsonrpc: "2.0", id, method: "tools/call",
      params: {
        name: tool, arguments: args,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientInfo": { name: "draft-tools-tests", version: "1.0.0" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });
}

async function callTool(tool: string, args: Record<string, unknown>, tenant: TenantContext, id = 1) {
  const response = await handler.fetch(toolRequest(tool, args, tenant, id), {
    authInfo: { token: "test", clientId: "test", scopes: ["mcp:read"], extra: { tenant } },
  });
  const contentType = response.headers.get("content-type") ?? "";
  const body = await response.text();
  if (contentType.includes("application/json")) return JSON.parse(body);
  const lines = body.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim());
  return JSON.parse(lines.at(-1) ?? "{}");
}

function ctx(orgId: string, userId: string): TenantContext {
  return { orgId, userId, role: "admin", tier: "shared" };
}
function textOf(payload: any) {
  return payload.result?.content?.[0]?.text ?? JSON.stringify(payload.result ?? payload.error);
}

describe("Step 13 draft tools over MCP", () => {
  it("registers the four draft tools", async () => {
    const response = await handler.fetch(
      new Request("http://localhost:8787/mcp", {
        method: "POST",
        headers: {
          host: "localhost:8787", "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/list",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientInfo": { name: "draft-tools-tests", version: "1.0.0" },
          "io.modelcontextprotocol/clientCapabilities": {},
        } } }),
      }),
      { authInfo: { token: "test", clientId: "test", scopes: ["mcp:read"], extra: { tenant: ctx("org_tools", "u1") } } },
    );
    const body = await response.text();
    const payload = JSON.parse(body.includes("data:") ? (body.split(/\r?\n/).filter(l=>l.startsWith("data:")).map(l=>l.slice(5).trim()).at(-1) ?? "{}") : body);
    const names = (payload.result?.tools ?? []).map((t: { name: string }) => t.name);
    for (const name of ["add_to_draft", "view_draft", "clear_draft", "submit_draft"]) {
      expect(names).toContain(name);
    }
  });

  it("builds and reads a draft over several tool calls", async () => {
    const c = ctx(`org_flow_${Date.now()}`, "u1");
    await callTool("add_to_draft", { customerId: "cus_flow" }, c, 1);
    await callTool("add_to_draft", { productId: "prd_flow", quantity: 3 }, c, 2);
    const view = await callTool("view_draft", {}, c, 3);
    expect(view.error).toBeUndefined();
    const draft = view.result?.structuredContent?.result ?? view.result?.structuredContent ?? {};
    expect(JSON.stringify(draft)).toContain("cus_flow");
    expect(JSON.stringify(draft)).toContain("prd_flow");
  });

  it("clears a draft", async () => {
    const c = ctx(`org_clear_${Date.now()}`, "u1");
    await callTool("add_to_draft", { customerId: "cus_x" }, c, 1);
    await callTool("clear_draft", {}, c, 2);
    const view = await callTool("view_draft", {}, c, 3);
    expect(JSON.stringify(view.result)).toContain("No draft");
  });

  it("rejects an invalid add_to_draft request", async () => {
    const c = ctx(`org_invalid_${Date.now()}`, "u1");
    const payload = await callTool("add_to_draft", {}, c);
    expect(textOf(payload)).toMatch(/customerId|productId/);
  });

  it("refuses to submit an incomplete draft", async () => {
    const c = ctx(`org_incomplete_${Date.now()}`, "u1");
    const payload = await callTool("submit_draft", {}, c);
    expect(textOf(payload).toLowerCase()).toMatch(/not complete|draft/);
  });

  it("isolates drafts across tenants with the same user id", async () => {
    const a = ctx(`org_iso_${Date.now()}_a`, "same-user");
    const b = ctx(`org_iso_${Date.now()}_b`, "same-user");
    await callTool("add_to_draft", { customerId: "cus_A_ONLY" }, a, 1);
    await callTool("add_to_draft", { customerId: "cus_B_ONLY" }, b, 2);
    const va = await callTool("view_draft", {}, a, 3);
    const vb = await callTool("view_draft", {}, b, 4);
    expect(JSON.stringify(va.result)).toContain("cus_A_ONLY");
    expect(JSON.stringify(va.result)).not.toContain("cus_B_ONLY");
    expect(JSON.stringify(vb.result)).toContain("cus_B_ONLY");
    expect(JSON.stringify(vb.result)).not.toContain("cus_A_ONLY");
  });

  it("returns a clear rate-limit error after 20 write calls", async () => {
    const c = ctx(`org_limit_${Date.now()}`, "u1");
    const results: any[] = [];
    for (let i = 0; i < 21; i++) {
      results.push(await callTool("add_to_draft", { productId: `prd_${i}` }, c, i + 1));
    }
    const limited = results.filter((r) => /Rate limit reached/.test(textOf(r)));
    expect(limited.length).toBeGreaterThan(0);
    expect(textOf(limited[0]!)).toMatch(/Try again in/);
  });
});
