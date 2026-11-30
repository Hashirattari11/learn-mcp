import { env } from "cloudflare:workers";
import { neon } from "@neondatabase/serverless";
import { describe, expect, it } from "vitest";

const runtimeEnv = env as unknown as {
  DEV_NEON_URL?: string;
  DEV_NEON_MIGRATIONS_URL?: string;
  SEED_ORG_ID?: string;
};
const hasDev = typeof runtimeEnv.DEV_NEON_URL === "string" && runtimeEnv.DEV_NEON_URL.length > 0;
const sql = hasDev ? neon(runtimeEnv.DEV_NEON_URL as string) : null;
const ownerSql =
  typeof runtimeEnv.DEV_NEON_MIGRATIONS_URL === "string" && runtimeEnv.DEV_NEON_MIGRATIONS_URL.length > 0
    ? neon(runtimeEnv.DEV_NEON_MIGRATIONS_URL as string)
    : null;

const BUSINESS_TABLES = [
  "customers", "categories", "products", "orders", "order_items",
  "staging.flat_sales", "staging.flat_sales_1nf",
  "staging.sales_2nf_orders", "staging.sales_2nf_lines",
];

describe("data matrix", () => {
  it.skipIf(!hasDev)("fails closed when no tenant is set", async () => {
    const rows = await sql!`SELECT count(*)::int AS n FROM orders`;
    expect(Number(rows[0]?.n ?? 0)).toBe(0);
  });

  it.skipIf(!hasDev || ownerSql === null)("RLS hides other companies even when a query has no WHERE clause", async () => {
    const orgA = "org_demo";
    const orgB = runtimeEnv.SEED_ORG_ID ?? "org_matrix_other";
    for (const org of [orgA, orgB]) {
      const results = await ownerSql!.transaction((txn) => [
        txn`SELECT set_config('app.tenant_id', ${org}, true)`,
        txn`SELECT org_id FROM orders`,
      ]);
      const rows = results[1] as unknown as Array<{ org_id: string }>;
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((row) => row.org_id === org)).toBe(true);
    }
  });

  describe.skipIf(!hasDev || ownerSql === null)("live two-company isolation on the dev branch", () => {
    const orgA = "org_demo";
    const orgB = runtimeEnv.SEED_ORG_ID ?? "org_matrix_other";

    it("never returns another company's rows from any business table", async () => {
      for (const table of BUSINESS_TABLES) {
        const a = await ownerSql!.transaction((txn) => [
          txn`SELECT set_config('app.tenant_id', ${orgA}, true)`,
          txn`SELECT count(*)::int AS n FROM ${txn.unsafe(table)}`,
        ]);
        const b = await ownerSql!.transaction((txn) => [
          txn`SELECT set_config('app.tenant_id', ${orgB}, true)`,
          txn`SELECT count(*)::int AS n FROM ${txn.unsafe(table)}`,
        ]);
        const rowsA = a[1] as unknown as Array<Record<string, unknown>>;
        const rowsB = b[1] as unknown as Array<Record<string, unknown>>;
        expect(Number(rowsA[0]?.n ?? 0)).toBeGreaterThan(0);
        expect(Number(rowsB[0]?.n ?? 0)).toBeGreaterThan(0);
        const cross = await ownerSql!.transaction((txn) => [
          txn`SELECT set_config('app.tenant_id', ${orgB}, true)`,
          txn`SELECT count(*)::int AS n FROM ${txn.unsafe(table)} WHERE org_id = ${orgA}`,
        ]);
        expect(Number(cross[1][0]?.n ?? 0)).toBe(0);
      }
    }, 30000);

    it("refuses a write for another company with WITH CHECK", async () => {
      await expect(
        sql!.transaction((txn) => [
          txn`SELECT set_config('app.tenant_id', ${orgA}, true)`,
          txn`INSERT INTO customers (org_id, customer_id, name, email, city)
               VALUES (${orgB}, ${`cus_bad_${crypto.randomUUID()}`}, 'Bad', 'bad@example.test', 'Nowhere')`,
        ]),
      ).rejects.toThrow();
    });
  });
});
