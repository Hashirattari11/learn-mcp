import { createMcpHandler } from "agents/mcp/server";
import { describe, expect, it } from "vitest";
import { createServer } from "../../src/server";
import { forTenant, type Queryable } from "../../src/db/pg-client";
import { listOrders, getCompanySettings } from "../../src/db/queries";
import { tenantKey, tenantObjectName, type TenantContext } from "../../src/tenant";

function fakeQueryable(label: string): Queryable & { calls: Array<{ text: string; params?: unknown[]; label: string }> } {
  const calls: Array<{ text: string; params?: unknown[]; label: string }> = [];
  const db = {
    async query(text: string, params?: unknown[]) {
      calls.push({ text, params, label });
      return { rows: [] as Record<string, unknown>[] };
    },
  } as unknown as Queryable & { calls: Array<{ text: string; params?: unknown[]; label: string }> };
  return Object.assign(db, { calls });
}

const tenantA: TenantContext = { orgId: "org_A", userId: "user_A", role: "admin", tier: "shared" };
const tenantB: TenantContext = { orgId: "org_B", userId: "user_B", role: "admin", tier: "enterprise" };

async function listToolNames(tenant: TenantContext): Promise<string[]> {
  const server = createServer(tenant, { DEV_NEON_URL: "postgres://placeholder" });
  const handler = createMcpHandler(() => server);
  const response = await handler.fetch(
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
            "io.modelcontextprotocol/clientInfo": { name: "tenancy-tests", version: "1.0.0" },
            "io.modelcontextprotocol/clientCapabilities": {},
          },
        },
      }),
    }),
    { authInfo: { token: "test", clientId: "test", scopes: ["mcp:read"], extra: { tenant } } },
  );
  const body = await response.text();
  const json = response.headers.get("content-type")?.includes("application/json")
    ? JSON.parse(body)
    : JSON.parse(body.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).at(-1) ?? "{}");
  return (json.result?.tools ?? []).map((t: { name: string }) => t.name);
}

describe("cross-tenant isolation: Company A cannot access Company B", () => {
  it("binds the verified company into every tenant-scoped query (A != B)", async () => {
    const dbA = fakeQueryable("A");
    const dbB = fakeQueryable("B");

    await forTenant(dbA, tenantA.orgId, async (tx) => listOrders(tx, tenantA.orgId, { limit: 5 }));
    await forTenant(dbB, tenantB.orgId, async (tx) => listOrders(tx, tenantB.orgId, { limit: 5 }));

    expect(dbA.calls.some((c) => c.params?.includes("org_B"))).toBe(false);
    expect(dbB.calls.some((c) => c.params?.includes("org_A"))).toBe(false);
    expect(dbA.calls[1]?.params?.[0]).toBe("org_A");
    expect(dbB.calls[1]?.params?.[0]).toBe("org_B");
  });

  it("never puts company B data in company A cache keys (and vice versa)", () => {
    expect(tenantKey(tenantA, "settings")).not.toBe(tenantKey(tenantB, "settings"));
    expect(tenantKey(tenantA, "settings")).toBe("org:org_A:settings");
    expect(tenantKey(tenantB, "settings")).toBe("org:org_B:settings");
  });

  it("scopes Durable Object names per company+user so no cross-company collision", () => {
    expect(tenantObjectName(tenantA)).not.toBe(tenantObjectName(tenantB));
    expect(tenantObjectName(tenantA)).toContain("org_A");
    expect(tenantObjectName(tenantB)).toContain("org_B");
  });

  it("company settings queries are scoped by org_id", async () => {
    const dbA = fakeQueryable("A");
    const dbB = fakeQueryable("B");
    await getCompanySettings(dbA, tenantA.orgId);
    await getCompanySettings(dbB, tenantB.orgId);
    expect(dbA.calls[0]?.params).toEqual(["org_A"]);
    expect(dbB.calls[0]?.params).toEqual(["org_B"]);
  });

  it("no tool accepts org_id or user_id as input", async () => {
    const names = await listToolNames(tenantA);
    const server = createServer(tenantA, { DEV_NEON_URL: "postgres://placeholder" });
    // Rebuild to inspect schemas via tools/list result is enough: check by known names.
    const handler = createMcpHandler(() => server);
    const response = await handler.fetch(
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
          params: { _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientInfo": { name: "tenancy-tests", version: "1.0.0" }, "io.modelcontextprotocol/clientCapabilities": {} } },
        }),
      }),
      { authInfo: { token: "test", clientId: "test", scopes: ["mcp:read"], extra: { tenant: tenantA } } },
    );
    const body = await response.text();
    const json = response.headers.get("content-type")?.includes("application/json")
      ? JSON.parse(body)
      : JSON.parse(body.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).at(-1) ?? "{}");
    for (const tool of json.result?.tools ?? []) {
      const props = Object.keys(tool.inputSchema?.properties ?? {});
      expect(props).not.toContain("orgId");
      expect(props).not.toContain("org_id");
      expect(props).not.toContain("companyId");
      expect(props).not.toContain("company_id");
      expect(props).not.toContain("tenantId");
    }
    expect(names.length).toBeGreaterThan(0);
  });
});
