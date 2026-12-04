import { describe, expect, it } from "vitest";
import { getTenantClient, type DbEnv, type Queryable } from "../src/db/pg-client";
import { forTenant } from "../src/db/pg-client";
import { listOrders } from "../src/db/queries";
import { isAdmin, tenantEnvelope, tenantKey, tenantObjectName, type TenantContext } from "../src/tenant";
import { listMyCompanies, updateCompanySettings } from "../src/company-tools";

const sharedTenant: TenantContext = { orgId: "org_A", userId: "user_A", role: "admin", tier: "shared" };
const enterpriseTenant: TenantContext = { orgId: "org_B", userId: "user_B", role: "member", tier: "enterprise" };

function fakeQueryable(): Queryable & { calls: Array<{ text: string; params?: unknown[] }> } {
  const calls: Array<{ text: string; params?: unknown[] }> = [];
  const db = {
    async query(text: string, params?: unknown[]) {
      calls.push({ text, params });
      return { rows: [] as Record<string, unknown>[] };
    },
  } as unknown as Queryable & { calls: Array<{ text: string; params?: unknown[] }> };
  return Object.assign(db, { calls });
}

function fakeD1(): D1Database {
  const statements: Array<{ query: string; params: unknown[] }> = [];
  const db = {
    prepare(query: string) {
      const stmt = {
        bind(...params: unknown[]) {
          return {
            async all() {
              statements.push({ query, params });
              return { results: [{ id: "org_A", name: "Acme", slug: "acme", role: "admin" }] };
            },
            async first() {
              statements.push({ query, params });
              return null;
            },
            async run() {
              statements.push({ query, params });
              return { success: true };
            },
          };
        },
      };
      return stmt;
    },
  };
  return db as unknown as D1Database;
}

describe("Step 07 tenant context helpers", () => {
  it("scopes KV keys by company", () => {
    expect(tenantKey(sharedTenant, "settings")).toBe("org:org_A:settings");
    expect(tenantKey(enterpriseTenant, "settings")).toBe("org:org_B:settings");
  });

  it("scopes Durable Object names by company and user", () => {
    expect(tenantObjectName(sharedTenant)).toBe("org:org_A:user:user_A");
    expect(tenantObjectName(enterpriseTenant)).toBe("org:org_B:user:user_B");
  });

  it("carries the tenant envelope", () => {
    expect(tenantEnvelope(sharedTenant, "req_1")).toEqual({ orgId: "org_A", userId: "user_A", requestId: "req_1" });
  });

  it("checks admin or owner membership", () => {
    expect(isAdmin(sharedTenant)).toBe(true);
    expect(isAdmin(enterpriseTenant)).toBe(false);
  });
});

describe("Step 07 tenant router", () => {
  it("routes shared-tier companies to the shared client", async () => {
    const client = await getTenantClient({ DEV_NEON_URL: "postgres://connector:pass@host/db" }, "shared");
    expect(client).toBeDefined();
  });

  it("routes enterprise-tier companies to their own client", async () => {
    const client = await getTenantClient(
      {
        DEV_NEON_URL: "postgres://connector:pass@host/db",
        HYPERDRIVE_ENTERPRISE: { connectionString: "postgres://ent:pass@host/db" },
      },
      "enterprise",
    );
    expect(client).toBeDefined();
  });
});

describe("Step 07 cross-company isolation", () => {
  it("binds the tenant company into every business query inside forTenant", async () => {
    const db = fakeQueryable();
    await forTenant(db, "org_A", async (tx) => listOrders(tx, "org_A", { limit: 5 }));
    expect(db.calls[1]?.params?.[0]).toBe("org_A");

    const dbB = fakeQueryable();
    await forTenant(dbB, "org_B", async (tx) => listOrders(tx, "org_B", { limit: 5 }));
    expect(dbB.calls[1]?.params?.[0]).toBe("org_B");
  });

  it("lists only the companies the user belongs to", async () => {
    const db = fakeD1();
    const companies = await listMyCompanies(db, "user_A");
    expect(companies).toEqual([{ orgId: "org_A", name: "Acme", slug: "acme", role: "admin" }]);
  });
});

describe("Step 07 company settings access control", () => {
  it("refuses settings updates from a non-admin", async () => {
    const env = {
      DEV_NEON_URL: "postgres://connector:pass@host/db",
      KV: { async get() { return null; }, async put() { return; }, async delete() { return; } },
    } as unknown as DbEnv;
    const response = await updateCompanySettings(env, enterpriseTenant, { currency: "USD" });
    expect(response.isError).toBe(true);
  });
});
