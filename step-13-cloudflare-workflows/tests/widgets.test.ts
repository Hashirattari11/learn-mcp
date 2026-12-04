import { createMcpHandler } from "agents/mcp/server";
import { describe, expect, it } from "vitest";
import { createServer } from "../src/server";
import type { TenantContext } from "../src/tenant";

const tenant: TenantContext = { orgId: "org_A", userId: "user_1", role: "admin", tier: "shared" };

function makeHandler() {
  const server = createServer(tenant, { DEV_NEON_URL: "postgres://placeholder" });
  return createMcpHandler(() => server);
}

async function rpc(method: string, params: Record<string, unknown> = {}, id = 1) {
  const response = await makeHandler().fetch(
    new Request("http://localhost:8787/mcp", {
      method: "POST",
      headers: {
        host: "localhost:8787",
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2026-07-28",
        "mcp-method": method,
        ...(typeof (params as any).uri === "string" ? { "Mcp-Name": (params as any).uri as string } : {}),
        ...(typeof (params as any).name === "string" ? { "Mcp-Name": (params as any).name as string } : {}),
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id,
        method,
        params: {
          ...params,
          _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientInfo": { name: "step-09-tests", version: "1.0.0" },
            "io.modelcontextprotocol/clientCapabilities": {},
            ...(params._meta as Record<string, unknown> | undefined),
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
  const lines = body.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim());
  return JSON.parse(lines.at(-1) ?? "{}");
}

describe("Step 09 MCP Apps widgets", () => {
  it("links UI-capable tools to ui:// widget resources", async () => {
    const payload = await rpc("tools/list");
    const tools = (payload.result?.tools ?? []) as Array<{ name: string; _meta?: any; description?: string }>;
    const byName = new Map(tools.map((t) => [t.name, t]));

    expect(byName.get("list_orders")?._meta?.ui?.resourceUri).toBe("ui://stockroom/orders-table.html");
    expect(byName.get("get_sales_summary")?._meta?.ui?.resourceUri).toBe("ui://stockroom/sales-chart.html");
    expect(byName.get("create_order")?._meta?.ui?.resourceUri).toBe("ui://stockroom/order-form.html");

    expect(byName.get("list_orders")?.description).toMatch(/table widget/i);
    expect(byName.get("get_sales_summary")?.description).toMatch(/chart widget/i);
    expect(byName.get("create_order")?.description).toMatch(/order form widget/i);
  });

  it("registers widget HTML resources", async () => {
    const payload = await rpc("resources/list");
    const resources = (payload.result?.resources ?? []) as Array<{ uri: string; name?: string; mimeType?: string }>;
    const uris = resources.map((r) => r.uri);
    expect(uris).toContain("ui://stockroom/orders-table.html");
    expect(uris).toContain("ui://stockroom/sales-chart.html");
    expect(uris).toContain("ui://stockroom/order-form.html");
  });

  it("serves self-contained widget HTML with expected behavior markers", async () => {
    const cases = [
      {
        uri: "ui://stockroom/orders-table.html",
        markers: ["<!doctype html>", "<div id=\"root\">", "Orders", "Load more", "list_orders"],
      },
      {
        uri: "ui://stockroom/sales-chart.html",
        markers: ["<!doctype html>", "<div id=\"root\">", "Sales summary", "Company-scoped"],
      },
      {
        uri: "ui://stockroom/order-form.html",
        markers: ["<!doctype html>", "<div id=\"root\">", "Create order", "create_order", "callServerTool"],
      },
    ] as const;

    for (const c of cases) {
      const payload = await rpc("resources/read", { uri: c.uri });
      const content = (payload.result?.contents ?? [])[0] as { uri?: string; mimeType?: string; text?: string } | undefined;
      expect(payload.error?.message ?? content?.uri ?? "no-content").toBe(c.uri);
      expect(content?.mimeType).toContain("text/html");
      const html = content?.text ?? "";
      for (const m of c.markers) expect(html).toContain(m);
    }
  });
});
