import { createMcpHandler } from "agents/mcp/server";
import { describe, expect, it } from "vitest";
import { createServer } from "../src/server";
import type { TenantContext } from "../src/tenant";

function makeEnv(settingsByOrg: Record<string, Record<string, unknown>> = {}) {
  const kv = new Map<string, string>();
  for (const [orgId, settings] of Object.entries(settingsByOrg)) {
    kv.set(`org:${orgId}:settings`, JSON.stringify({ orgId, ...settings }));
  }
  return {
    DEV_NEON_URL: "postgres://placeholder",
    KV: {
      async get(key: string) { return kv.get(key) ?? null; },
      async put(key: string, value: string) { kv.set(key, value); },
      async delete(key: string) { kv.delete(key); },
    },
  } as any;
}

async function rpc(tenant: TenantContext, env: any, method: string, params: Record<string, unknown> = {}, id = 1) {
  const server = createServer(tenant, env);
  const handler = createMcpHandler(() => server);
  const response = await handler.fetch(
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
            "io.modelcontextprotocol/clientInfo": { name: "step-10-tests", version: "1.0.0" },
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

describe("Step 10 Skills over MCP", () => {
  const tenantA: TenantContext = { orgId: "org_A", userId: "user_a", role: "admin", tier: "shared" };
  const tenantB: TenantContext = { orgId: "org_B", userId: "user_b", role: "admin", tier: "shared" };
  const env = makeEnv({
    org_A: {
      playbookSalesTargets: "Target A: 100 units",
      playbookProductTerms: "Terms A: Net 30",
      playbookSignOffSteps: "Sign-off A: Manager approval",
      playbookUpdatedAt: "2026-12-01T00:00:00Z",
    },
    org_B: {
      playbookSalesTargets: "Target B: 200 units",
      playbookProductTerms: "Terms B: Net 60",
      playbookSignOffSteps: "Sign-off B: Director approval",
      playbookUpdatedAt: "2026-12-02T00:00:00Z",
    },
  });

  it("lists shared and company playbook skills", async () => {
    const payload = await rpc(tenantA, env, "skills/list");
    expect(payload.error).toBeUndefined();
    expect(payload.result?.cacheScope).toBe("private");
    const names = (payload.result?.skills ?? []).map((s: any) => s.frontmatter?.name);
    expect(names).toContain("monthly-sales-review");
    expect(names).toContain("company-playbook");
  });

  it("gets shared playbook and company playbook by URI", async () => {
    const shared = await rpc(tenantA, env, "skills/get", { uri: "skill://monthly-sales-review/SKILL.md" });
    expect(shared.error).toBeUndefined();
    expect(shared.result?.cacheScope).toBe("private");
    expect(shared.result?.skill?.frontmatter?.name).toBe("monthly-sales-review");

    const playbook = await rpc(tenantA, env, "skills/get", { uri: "skill://company-playbook/SKILL.md" });
    expect(playbook.error).toBeUndefined();
    expect(playbook.result?.skill?.frontmatter?.name).toBe("company-playbook");
  });

  it("reads skill files via resources/read", async () => {
    const shared = await rpc(tenantA, env, "resources/read", { uri: "skill://monthly-sales-review/SKILL.md" });
    const sharedText = shared.result?.contents?.[0]?.text ?? "";
    expect(sharedText).toContain("# Monthly Sales Review");
    expect(sharedText).toContain("get_sales_summary");

    const playbook = await rpc(tenantA, env, "resources/read", { uri: "skill://company-playbook/SKILL.md" });
    const playbookText = playbook.result?.contents?.[0]?.text ?? "";
    expect(playbookText).toContain("# Company Playbook");
    expect(playbookText).toContain("Target A: 100 units");
  });

  it("isolates company playbook across tenants through skills/list, skills/get and resources/read", async () => {
    const listA = await rpc(tenantA, env, "skills/list");
    const listB = await rpc(tenantB, env, "skills/list");
    expect(JSON.stringify(listA.result)).toContain("org_A");
    expect(JSON.stringify(listA.result)).not.toContain("Target B");
    expect(JSON.stringify(listB.result)).toContain("org_B");
    expect(JSON.stringify(listB.result)).not.toContain("Target A");

    const getA = await rpc(tenantA, env, "skills/get", { uri: "skill://company-playbook/SKILL.md" });
    const getB = await rpc(tenantB, env, "skills/get", { uri: "skill://company-playbook/SKILL.md" });
    expect(getA.result?.skill?.frontmatter?.metadata?.orgId).toBe("org_A");
    expect(getB.result?.skill?.frontmatter?.metadata?.orgId).toBe("org_B");
    expect(JSON.stringify(getA.result)).not.toContain("Target B");
    expect(JSON.stringify(getB.result)).not.toContain("Target A");

    const readA = await rpc(tenantA, env, "resources/read", { uri: "skill://company-playbook/SKILL.md" });
    const readB = await rpc(tenantB, env, "resources/read", { uri: "skill://company-playbook/SKILL.md" });
    const textA = readA.result?.contents?.[0]?.text ?? "";
    const textB = readB.result?.contents?.[0]?.text ?? "";
    expect(textA).toContain("Target A: 100 units");
    expect(textA).not.toContain("Target B");
    expect(textB).toContain("Target B: 200 units");
    expect(textB).not.toContain("Target A");
  });

  it("does not allow a member to call update_company_playbook", async () => {
    const member: TenantContext = { orgId: "org_A", userId: "user_member", role: "member", tier: "shared" };
    const payload = await rpc(member, env, "tools/call", {
      name: "update_company_playbook",
      arguments: { salesTargets: "should not work" },
    }, 2);
    const text = payload.result?.content?.[0]?.text ?? JSON.stringify(payload.result ?? payload.error);
    expect(text.toLowerCase()).toMatch(/not an admin|admin/);
  });

  it("rejects an invalid skill identifier", async () => {
    const payload = await rpc(tenantA, env, "skills/get", { uri: "skill://not-a-served-skill/SKILL.md" });
    expect(payload.error).toBeDefined();
    expect(payload.error?.code ?? -32602).toBe(-32602);
  });

  it("handles a missing skill on resources/read safely", async () => {
    const payload = await rpc(tenantA, env, "resources/read", { uri: "skill://not-a-served-skill/SKILL.md" });
    expect(payload.error).toBeDefined();
  });

  it("still serves the plain MCP tool surface (fallback) alongside skills", async () => {
    const payload = await rpc(tenantA, env, "tools/list");
    expect(payload.error).toBeUndefined();
    const names = (payload.result?.tools ?? []).map((t: { name: string }) => t.name);
    expect(names).toContain("list_orders");
    expect(names).toContain("get_sales_summary");
    expect(names).toContain("update_company_playbook");
  });

  it("returns a playbook skill with no company data when settings are empty", async () => {
    const emptyEnv = makeEnv({});
    const payload = await rpc(tenantA, emptyEnv, "skills/get", { uri: "skill://company-playbook/SKILL.md" });
    expect(payload.error).toBeUndefined();
    expect(payload.result?.skill?.frontmatter?.name).toBe("company-playbook");
    const read = await rpc(tenantA, emptyEnv, "resources/read", { uri: "skill://company-playbook/SKILL.md" });
    const text = read.result?.contents?.[0]?.text ?? "";
    expect(text).toContain("(not set)");
  });
});
