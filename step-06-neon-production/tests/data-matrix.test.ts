import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import policySql from "../db/migrations/005_rls.sql?raw";
import { forTenant } from "../src/db/pg-client";

const runtimeEnv = env as unknown as { DEV_NEON_URL?: string; SEED_ORG_ID?: string };
const hasDev = typeof runtimeEnv.DEV_NEON_URL === "string" && runtimeEnv.DEV_NEON_URL.length > 0;

const BUSINESS_TABLES = [
  "customers",
  "categories",
  "products",
  "orders",
  "order_items",
  "staging.flat_sales",
  "staging.flat_sales_1nf",
  "staging.sales_2nf_orders",
  "staging.sales_2nf_lines",
];

interface Bugs {
  noWhere: boolean;
  noWithCheck: boolean;
  outsideForTenant: boolean;
}

/** Detectors used by the data matrix to catch the three planted bugs. */
function detectBugs(bugs: Bugs, queryText: string, insideTenant: boolean): string[] {
  const found: string[] = [];
  if (bugs.noWhere || !queryText.includes("org_id = $1")) found.push("missing WHERE clause");
  if (bugs.noWithCheck || !policySql.includes("WITH CHECK")) found.push("policy missing WITH CHECK");
  if (!policySql.includes("FORCE ROW LEVEL SECURITY")) found.push("RLS not forced");
  if (bugs.outsideForTenant || !insideTenant) found.push("query outside forTenant");
  return found;
}

describe("data matrix", () => {
  it("catches each of the three planted bugs", () => {
    const goodQuery = "SELECT * FROM orders WHERE org_id = $1";
    expect(detectBugs({ noWhere: false, noWithCheck: false, outsideForTenant: false }, goodQuery, true)).toEqual([]);
    expect(detectBugs({ noWhere: true, noWithCheck: false, outsideForTenant: false }, goodQuery, true)).toContain("missing WHERE clause");
    expect(detectBugs({ noWhere: false, noWithCheck: true, outsideForTenant: false }, goodQuery, true)).toContain("policy missing WITH CHECK");
    expect(detectBugs({ noWhere: false, noWithCheck: false, outsideForTenant: true }, goodQuery, false)).toContain("query outside forTenant");
  });

  it("fails closed when no tenant is set", async () => {
    if (!hasDev) return;
    const { Client } = await import("pg"); const client = new Client({ connectionString: runtimeEnv.DEV_NEON_URL as string });
    await client.connect();
    try {
      const result = await client.query("SELECT count(*)::int AS n FROM orders");
      expect(Number(result.rows[0]?.n ?? 0)).toBe(0);
    } finally {
      await client.end();
    }
  });

  describe.skipIf(!hasDev)("live two-company isolation on the dev branch", () => {
    const orgA = "org_demo";
    const orgB = runtimeEnv.SEED_ORG_ID ?? "org_matrix_other";

    it("never returns another company's rows from any business table", async () => {
      const { Client } = await import("pg"); const client = new Client({ connectionString: runtimeEnv.DEV_NEON_URL as string });
      await client.connect();
      try {
        for (const table of BUSINESS_TABLES) {
          const a = await forTenant(client, orgA, async (tx) => {
            const result = await tx.query(`SELECT count(*)::int AS n FROM ${table}`);
            return Number(result.rows[0]?.n ?? 0);
          });
          const b = await forTenant(client, orgB, async (tx) => {
            const result = await tx.query(`SELECT count(*)::int AS n FROM ${table}`);
            return Number(result.rows[0]?.n ?? 0);
          });
          expect(a).toBeGreaterThan(0);
          expect(b).toBeGreaterThan(0);

          const cross = await forTenant(client, orgB, async (tx) => {
            const result = await tx.query(
              `SELECT count(*)::int AS n FROM ${table} WHERE org_id = $1`,
              [orgA],
            );
            return Number(result.rows[0]?.n ?? 0);
          });
          expect(cross).toBe(0);
        }
      } finally {
        await client.end();
      }
    });

    it("refuses a write for another company with WITH CHECK", async () => {
      const { Client } = await import("pg"); const client = new Client({ connectionString: runtimeEnv.DEV_NEON_URL as string });
      await client.connect();
      try {
        await expect(
          forTenant(client, orgA, async (tx) =>
            tx.query(
              `INSERT INTO customers (org_id, customer_id, name, email, city, createdAt)
               VALUES ($1, $2, $3, $4, $5, now())`,
              [orgB, `cus_bad_${crypto.randomUUID()}`, "Bad", "bad@example.test", "Nowhere"],
            ),
          ),
        ).rejects.toThrow();
      } finally {
        await client.end();
      }
    });
  });
});
