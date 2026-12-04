import { createMcpHandler } from "agents/mcp/server";
import { describe, expect, it } from "vitest";
import { createServer } from "../src/server";
import { embedText, toVectorLiteral } from "../src/embeddings";
import type { TenantContext } from "../src/tenant";

const admin: TenantContext = { orgId: "org_demo", userId: "user_1", role: "admin", tier: "shared" };
const member: TenantContext = { orgId: "org_demo", userId: "user_2", role: "member", tier: "shared" };

function fakeDb(rowsByMatch: Array<{ match: RegExp; rows?: any[]; onQuery?: (text: string, params: unknown[]) => any[] }>) {
  const calls: Array<{ text: string; params: unknown[] }> = [];
  const query = async (text: string, params: unknown[] = []) => {
    calls.push({ text, params });
    const found = rowsByMatch.find((r) => r.match.test(text));
    if (found?.onQuery) return { rows: found.onQuery(text, params) };
    return { rows: found?.rows ?? [] };
  };
  return { calls, db: { query, transaction: async <T>(fn: (tx: any) => Promise<T>) => fn({ query }) } as any };
}

async function callTool(ctx: TenantContext, env: any, name: string, args: Record<string, unknown>) {
  const server = createServer(ctx, env);
  const handler = createMcpHandler(() => server);
  const response = await handler.fetch(
    new Request("http://localhost:8787/mcp", {
      method: "POST",
      headers: {
        host: "localhost:8787",
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2026-07-28",
        "mcp-method": "tools/call",
        "mcp-name": name,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name,
          arguments: args,
          _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0.0" },
            "io.modelcontextprotocol/clientCapabilities": {},
          },
        },
      }),
    }),
    { authInfo: { token: "test", clientId: "test", scopes: ["mcp:read"], extra: { tenant: ctx } } } as any,
  );
  const body = await response.text();
  const contentType = response.headers.get("content-type") ?? "";
  return contentType.includes("application/json")
    ? JSON.parse(body)
    : JSON.parse(body.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).at(-1) ?? "{}");
}

describe("semantic search tools", () => {
  it("search_sales_policy returns cited passages", async () => {
    const { db, calls } = fakeDb([
      {
        match: /FROM policy_passages p/i,
        rows: [
          { document_id: "discount-policy", title: "Discount Policy", line: 1, content: "Sales reps may offer up to 10% discount to new customers without manager approval.", similarity: 0.91 },
        ],
      },
    ]);
    const env = { __testDb: db, TEST_EMBEDDER: "1" } as any;
    const payload = await callTool(admin, env, "search_sales_policy", { question: "discount for new customer", limit: 3 });
    const text = payload.result?.content?.[0]?.text ?? "";
    expect(text).toContain("discount-policy");
    expect(text).toContain("1");
    expect(payload.result?.structuredContent?.result?.abstained).toBe(false);
    expect(payload.result?.structuredContent?.result?.passages?.[0]).toMatchObject({ documentId: "discount-policy", line: 1 });
    // Ensure org_id is bound in query
    expect(calls.some((c) => /policy_passages/.test(c.text) && c.params[0] === "org_demo")).toBe(true);
  });

  it("search_sales_policy abstains when nothing is close enough", async () => {
    const { db } = fakeDb([
      { match: /FROM policy_passages p/i, rows: [{ document_id: "discount-policy", title: "Discount Policy", line: 1, content: "x", similarity: 0.1 }] },
    ]);
    const env = { __testDb: db, TEST_EMBEDDER: "1" } as any;
    const payload = await callTool(admin, env, "search_sales_policy", { question: "moon shipping drone policy", limit: 3 });
    expect(payload.result?.structuredContent?.result?.abstained).toBe(true);
    expect(payload.result?.content?.[0]?.text ?? "").toMatch(/do not cover|abstain/i);
  });

  it("find_products scopes to company and returns similarity", async () => {
    const { db, calls } = fakeDb([
      { match: /FROM products/i, rows: [{ product_id: "prd_1", name: "Wireless Scanner", description: "Portable wireless barcode scanner", list_price: 189, similarity: 0.88 }] },
    ]);
    const env = { __testDb: db, TEST_EMBEDDER: "1" } as any;
    const payload = await callTool(admin, env, "find_products", { query: "wireless scanner for checkout", limit: 5 });
    expect(payload.result?.structuredContent?.result?.[0]).toMatchObject({ productId: "prd_1", name: "Wireless Scanner" });
    expect(calls.some((c) => /FROM products/.test(c.text) && c.params[0] === "org_demo")).toBe(true);
  });

  it("add_policy_document rejects non-admin", async () => {
    const { db } = fakeDb([]);
    const env = { __testDb: db, TEST_EMBEDDER: "1" } as any;
    const payload = await callTool(member, env, "add_policy_document", { documentId: "d1", title: "Doc", content: "1. Rule" });
    expect(payload.result?.isError).toBe(true);
    expect(payload.result?.content?.[0]?.text).toMatch(/admin/i);
  });

  it("add_policy_document inserts passages with embeddings", async () => {
    const { db, calls } = fakeDb([
      { match: /SELECT 1 FROM policy_documents/i, rows: [] },
      { match: /DELETE FROM policy_passages/i, rows: [] },
      { match: /INSERT INTO policy_documents/i, rows: [] },
      { match: /INSERT INTO policy_passages/i, rows: [] },
    ]);
    const env = { __testDb: db, TEST_EMBEDDER: "1" } as any;
    const payload = await callTool(admin, env, "add_policy_document", { documentId: "discount-policy", title: "Discount Policy", content: "1. Up to 10% discount.\n2. Above 10% needs approval." });
    expect(payload.result?.isError).toBeFalsy();
    expect(payload.result?.structuredContent?.result).toMatchObject({ documentId: "discount-policy", passages: 2, replaced: false });
    const insertPassageCalls = calls.filter((c) => /INSERT INTO policy_passages/i.test(c.text));
    expect(insertPassageCalls).toHaveLength(2);
    expect(insertPassageCalls[0].params[0]).toBe("org_demo");
  });

  it("add_policy_document rejects too-large documents", async () => {
    const { db } = fakeDb([]);
    const env = { __testDb: db, TEST_EMBEDDER: "1" } as any;
    const huge = "1. Rule\n".repeat(5000);
    const payload = await callTool(admin, env, "add_policy_document", { documentId: "big", title: "Big", content: huge });
    expect(payload.result?.isError).toBe(true);
    expect(payload.result?.content?.[0]?.text).toMatch(/too large|too big|20000/i);
  });
});
