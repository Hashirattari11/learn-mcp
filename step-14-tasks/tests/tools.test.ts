import { createMcpHandler } from "agents/mcp/server";
import { describe, expect, it } from "vitest";
import { createServer } from "../src/server";
import type { TenantContext } from "../src/tenant";

const tenant: TenantContext = { orgId: "org_A", userId: "user_1", role: "admin", tier: "shared" };
const server = createServer(tenant, { DEV_NEON_URL: "postgres://placeholder" });
const testHandler = createMcpHandler(() => server);

async function listTools() {
  const response = await testHandler.fetch(
    new Request("http://localhost:8787/mcp", {
      method: "POST",
      headers: {
        host: "localhost:8787",
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2026-07-28",
        "mcp-method": "tools/list",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {
          _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientInfo": { name: "step-09-tests", version: "1.0.0" },
            "io.modelcontextprotocol/clientCapabilities": {},
          },
        },
      }),
    }),
    {
      authInfo: {
        token: "test",
        clientId: "test",
        scopes: ["mcp:read"],
        extra: { tenant },
      },
    },
  );
  const contentType = response.headers.get("content-type") ?? "";
  const body = await response.text();
  if (contentType.includes("application/json")) return JSON.parse(body);
  const lines = body.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim());
  return JSON.parse(lines.at(-1) ?? "{}");
}

describe("Step 13 tool surface", () => {
  it("exposes the production and company tools", async () => {
    const payload = await listTools();
    const names = (payload.result?.tools ?? []).map((tool: { name: string }) => tool.name);
    expect(names).toEqual([
      "describe_schema",
      "answer_business_question",
      "compare_designs",
      "list_orders",
      "get_sales_summary",
      "create_order",
      "add_to_draft",
      "view_draft",
      "clear_draft",
      "submit_draft",
      "bulk_import_orders",
      "get_import_status",
      "generate_sales_report",
      "start_sales_report",
      "get_report_status",
      "approve_report",
      "tasks_get",
      "tasks_cancel",
      "tasks_update",
      "search_sales_policy",
      "find_products",
      "add_policy_document",
      "list_my_companies",
      "get_company_settings",
      "update_company_settings",
      "update_company_playbook",
      "invite_member",
      "remove_member",
    ]);
    for (const tool of payload.result.tools) {
      expect(tool.annotations.destructiveHint).toBe(tool.name === "remove_member");
      expect(tool.annotations.readOnlyHint).toBe(
        ["describe_schema", "answer_business_question", "compare_designs", "list_orders", "get_sales_summary", "view_draft", "get_import_status", "get_report_status", "tasks_get", "search_sales_policy", "find_products", "list_my_companies", "get_company_settings"].includes(tool.name),
      );
    }
  });

  it("offers the ten named questions and validates write input", async () => {
    const payload = await listTools();
    const tools = payload.result.tools as Array<{
      name: string;
      inputSchema?: { properties?: Record<string, { enum?: string[] }> };
    }>;
    const question = tools.find((tool) => tool.name === "answer_business_question");
    expect(question?.inputSchema?.properties?.question?.enum).toEqual([
      "monthly_revenue", "top_products", "best_customers", "sales_by_category",
      "order_count_by_month", "average_order_value", "customer_cities",
      "product_revenue", "orders_in_date_range", "revenue_by_customer",
    ]);

    const create = tools.find((tool) => tool.name === "create_order");
    expect(create?.inputSchema?.properties?.items).toBeDefined();
  });

  it("includes membership details in list_my_companies text content", async () => {
    const db = {
      prepare: (sql: string) => {
        const stmt = {
          bind: (..._args: unknown[]) => stmt,
          all: async () => ({
            results: sql.includes('FROM "organization"')
              ? [{ id: "org_123", name: "Acme Co", slug: "acme", role: "admin" }]
              : [],
          }),
          first: async () => null,
        };
        return stmt;
      },
    } as unknown as D1Database;

    const env = { DEV_NEON_URL: "postgres://placeholder", DB: db };
    const s = createServer(tenant, env as any);
    const h = createMcpHandler(() => s);

    const response = await h.fetch(
      new Request("http://localhost:8787/mcp", {
        method: "POST",
        headers: {
          host: "localhost:8787",
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2026-07-28",
          "mcp-method": "tools/call",
          "mcp-name": "list_my_companies",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: {
            name: "list_my_companies",
            arguments: {},
            _meta: {
              "io.modelcontextprotocol/protocolVersion": "2026-07-28",
              "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0.0" },
              "io.modelcontextprotocol/clientCapabilities": {},
            },
          },
        }),
      }),
      {
        authInfo: {
          token: "test",
          clientId: "test",
          scopes: ["mcp:read"],
          extra: { tenant },
        },
      },
    );

    const contentType = response.headers.get("content-type") ?? "";
    const body = await response.text();
    const payload = contentType.includes("application/json")
      ? JSON.parse(body)
      : JSON.parse(body.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).at(-1) ?? "{}");

    const text = payload.result?.content?.[0]?.text ?? "";
    expect(text).toContain("1 company.");
    expect(text).toContain("org_123");
    expect(text).toContain("Acme Co");
    expect(text).toContain("acme");
    expect(text).toContain("admin");
    expect(payload.result?.structuredContent?.result?.[0]).toMatchObject({
      orgId: "org_123",
      name: "Acme Co",
      slug: "acme",
      role: "admin",
    });
  });
});


