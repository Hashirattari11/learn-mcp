import { createHash } from "node:crypto";
import { env } from "cloudflare:workers";
import { neon } from "@neondatabase/serverless";
import { beforeAll, describe, expect, it } from "vitest";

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

function md5(value: string): string {
  return createHash("md5").update(value).digest("hex").slice(0, 12);
}

async function ensureSeed(org: string) {
  if (!ownerSql) return;
  const category = "Hardware";
  const categoryId = `cat_${md5(category)}`;
  const email = `${org}@example.test`;
  const customerId = `cus_${md5(email)}`;
  const product = `Product ${org}`;
  const productId = `prd_${md5(product)}`;
  const orderId = `ord_seed_${md5(org)}`;
  const customerName = `Customer ${org}`;

  await ownerSql.transaction((txn) => [
    txn`SELECT set_config('app.tenant_id', ${org}, true)`,
    txn`INSERT INTO categories (org_id, category_id, name) VALUES (${org}, ${categoryId}, ${category}) ON CONFLICT DO NOTHING`,
    txn`INSERT INTO customers (org_id, customer_id, name, email, city) VALUES (${org}, ${customerId}, ${customerName}, ${email}, 'City') ON CONFLICT DO NOTHING`,
    txn`INSERT INTO products (org_id, product_id, category_id, name, list_price) VALUES (${org}, ${productId}, ${categoryId}, ${product}, 10) ON CONFLICT DO NOTHING`,
    txn`INSERT INTO orders (org_id, order_id, customer_id, order_date) VALUES (${org}, ${orderId}, ${customerId}, CURRENT_DATE) ON CONFLICT DO NOTHING`,
    txn`INSERT INTO order_items (org_id, order_id, product_id, quantity, unit_price) VALUES (${org}, ${orderId}, ${productId}, 1, 10) ON CONFLICT DO NOTHING`,
    txn`INSERT INTO staging.flat_sales (org_id, order_id, order_date, customer_name, customer_email, customer_city, product_names, category, unit_price, quantity) VALUES (${org}, ${orderId}, CURRENT_DATE, ${customerName}, ${email}, 'City', ${product}, ${category}, 10, 1) ON CONFLICT DO NOTHING`,
    txn`INSERT INTO staging.flat_sales_1nf (org_id, order_id, order_date, customer_name, customer_email, customer_city, product_name, category, unit_price, quantity) VALUES (${org}, ${orderId}, CURRENT_DATE, ${customerName}, ${email}, 'City', ${product}, ${category}, 10, 1) ON CONFLICT DO NOTHING`,
    txn`INSERT INTO staging.sales_2nf_orders (org_id, order_id, order_date, customer_name, customer_email, customer_city) VALUES (${org}, ${orderId}, CURRENT_DATE, ${customerName}, ${email}, 'City') ON CONFLICT DO NOTHING`,
    txn`INSERT INTO staging.sales_2nf_lines (org_id, order_id, product_name, category, unit_price, quantity) VALUES (${org}, ${orderId}, ${product}, ${category}, 10, 1) ON CONFLICT DO NOTHING`,
  ]);
}

describe("data matrix", () => {
  it.skipIf(!hasDev)("fails closed when no tenant is set", async () => {
    const rows = await sql!`SELECT count(*)::int AS n FROM orders`;
    expect(Number(rows[0]?.n ?? 0)).toBe(0);
  });

  it.skipIf(!hasDev || ownerSql === null)("RLS hides other companies even when a query has no WHERE clause", async () => {
    const orgA = "org_demo";
    const orgB = runtimeEnv.SEED_ORG_ID ?? "org_matrix_other";
    await ensureSeed(orgA);
    await ensureSeed(orgB);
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

    beforeAll(async () => {
      await ensureSeed(orgA);
      await ensureSeed(orgB);
    });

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
