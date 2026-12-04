import { env } from "cloudflare:workers";
import { neon } from "@neondatabase/serverless";
import { describe, expect, it } from "vitest";
import { handler } from "../src/handler";
import type { TenantContext } from "../src/tenant";

const runtimeEnv = env as unknown as {
  DEV_NEON_URL?: string;
  DEV_NEON_MIGRATIONS_URL?: string;
};
const hasBoth =
  typeof runtimeEnv.DEV_NEON_URL === "string" &&
  runtimeEnv.DEV_NEON_URL.length > 0 &&
  typeof runtimeEnv.DEV_NEON_MIGRATIONS_URL === "string" &&
  runtimeEnv.DEV_NEON_MIGRATIONS_URL.length > 0;

const appSql = hasBoth ? neon(runtimeEnv.DEV_NEON_URL as string) : null;
const ownerSql = hasBoth ? neon(runtimeEnv.DEV_NEON_MIGRATIONS_URL as string) : null;

const TABLES = ["customers", "categories", "products", "orders", "order_items", "staging.flat_sales"];

function toolRequest(tool: string, args: Record<string, unknown>, tenant: TenantContext, id: number) {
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
      jsonrpc: "2.0", id, method: "tools/call",
      params: {
        name: tool, arguments: args,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientInfo": { name: "isolation-matrix", version: "1.0.0" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });
}

async function callTool(tool: string, args: Record<string, unknown>, tenant: TenantContext, id: number) {
  const response = await handler.fetch(toolRequest(tool, args, tenant, id), {
    authInfo: { token: "test", clientId: "test", scopes: ["mcp:read"], extra: { tenant } },
  });
  const contentType = response.headers.get("content-type") ?? "";
  const body = await response.text();
  if (contentType.includes("application/json")) return JSON.parse(body);
  const lines = body.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim());
  return JSON.parse(lines.at(-1) ?? "{}");
}

async function countAs(org: string, table: string, whereOrg?: string) {
  const results = await ownerSql!.transaction((txn) => [
    txn`SELECT set_config('app.tenant_id', ${org}, true)`,
    whereOrg
      ? txn`SELECT count(*)::int AS n FROM ${txn.unsafe(table)} WHERE org_id = ${whereOrg}`
      : txn`SELECT count(*)::int AS n FROM ${txn.unsafe(table)}`,
  ]);
  return Number(results[1][0]?.n ?? 0);
}

describe.skipIf(!hasBoth)("development two-tenant isolation matrix", () => {
  const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  const orgA = `org_matrix_a_${suffix}`;
  const orgB = `org_matrix_b_${suffix}`;
  const tenantA: TenantContext = { orgId: orgA, userId: "user_a", role: "admin", tier: "shared" };
  const tenantB: TenantContext = { orgId: orgB, userId: "user_b", role: "admin", tier: "shared" };

  it("seeds two isolated organizations as stockroom_owner", async () => {
    await ownerSql!.transaction((txn) => {
      const queries: Array<ReturnType<typeof txn>> = [];
      for (const org of [orgA, orgB]) {
        queries.push(txn`SELECT set_config('app.tenant_id', ${org}, true)`);
        queries.push(txn`INSERT INTO categories (org_id, category_id, name) VALUES (${org}, ${`cat_${org}`}, 'Hardware') ON CONFLICT DO NOTHING`);
        queries.push(txn`INSERT INTO customers (org_id, customer_id, name, email, city) VALUES (${org}, ${`cus_${org}`}, ${`Customer ${org}`}, ${`${org}@example.test`}, 'Test City') ON CONFLICT DO NOTHING`);
        queries.push(txn`INSERT INTO products (org_id, product_id, category_id, name, list_price) VALUES (${org}, ${`prd_${org}`}, ${`cat_${org}`}, ${`Product ${org}`}, 100) ON CONFLICT DO NOTHING`);
        queries.push(txn`INSERT INTO orders (org_id, order_id, customer_id, order_date) VALUES (${org}, ${`ord_${org}`}, ${`cus_${org}`}, CURRENT_DATE) ON CONFLICT DO NOTHING`);
        queries.push(txn`INSERT INTO order_items (org_id, order_id, product_id, quantity, unit_price) VALUES (${org}, ${`ord_${org}`}, ${`prd_${org}`}, 2, 100) ON CONFLICT DO NOTHING`);
        queries.push(txn`INSERT INTO staging.flat_sales (org_id, order_id, order_date, customer_name, customer_email, customer_city, product_names, category, unit_price, quantity) VALUES (${org}, ${`ord_${org}`}, CURRENT_DATE, ${`Customer ${org}`}, ${`${org}@example.test`}, 'Test City', ${`Product ${org}`}, 'Hardware', 100, 2) ON CONFLICT DO NOTHING`);
      }
      return queries;
    });
  });

  it("reads only its own rows from every business table", async () => {
    for (const table of TABLES) {
      for (const [tenant, other] of [[orgA, orgB], [orgB, orgA]]) {
        expect(await countAs(tenant, table)).toBeGreaterThan(0);
        expect(await countAs(tenant, table, other)).toBe(0);
      }
    }
  }, 30000);

  it("fails closed with no tenant context", async () => {
    const rows = await appSql!`SELECT count(*)::int AS n FROM orders`;
    expect(Number(rows[0]?.n ?? 0)).toBe(0);
  });

  it("rejects cross-tenant INSERT by WITH CHECK", async () => {
    await expect(
      appSql!.transaction((txn) => [
        txn`SELECT set_config('app.tenant_id', ${orgA}, true)`,
        txn`INSERT INTO customers (org_id, customer_id, name, email, city, "createdAt") VALUES (${orgB}, ${`cus_bad_${suffix}`}, 'Bad', 'bad@example.test', 'Nowhere', now())`,
      ]),
    ).rejects.toThrow();
  });

  it("cannot UPDATE or DELETE another tenant's rows", async () => {
    await expect(
      appSql!.transaction((txn) => [
        txn`SELECT set_config('app.tenant_id', ${orgA}, true)`,
        txn`UPDATE customers SET city = 'Hacked' WHERE org_id = ${orgB}`,
      ]),
    ).rejects.toThrow();
    await expect(
      appSql!.transaction((txn) => [
        txn`SELECT set_config('app.tenant_id', ${orgA}, true)`,
        txn`DELETE FROM customers WHERE org_id = ${orgB}`,
      ]),
    ).rejects.toThrow();
  });

});
