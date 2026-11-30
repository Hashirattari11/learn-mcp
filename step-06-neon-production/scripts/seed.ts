import { neon } from "@neondatabase/serverless";

// Seeding writes demo data and MUST run as stockroom_owner.
const url = process.env.DEV_NEON_MIGRATIONS_URL ?? process.env.NEON_URL;
const orgId = process.env.SEED_ORG_ID;

if (!url) {
  throw new Error("DEV_NEON_MIGRATIONS_URL is not set. Add the stockroom_owner connection string to your gitignored .dev.vars.");
}
if (!orgId) {
  throw new Error(
    "SEED_ORG_ID is not set. Find your organization id in the D1 member table, then add it to .dev.vars.",
  );
}

const sql = neon(url);
const demo = "org_demo";

type Row = Record<string, unknown>;
const str = (value: unknown) => String(value);
const num = (value: unknown) => Number(value);
const dateStr = (value: unknown) => new Date(value as string).toISOString().slice(0, 10);

// FORCE RLS applies to the owner too. Read the demo company first with its
// tenant set, then insert into the target company with that tenant set.
const [ , categories, customers, products, orders, items, flat ] = await sql.transaction((txn) => [
  txn`SELECT set_config('app.tenant_id', ${demo}, true)`,
  txn`SELECT * FROM categories WHERE org_id = ${demo}`,
  txn`SELECT * FROM customers WHERE org_id = ${demo}`,
  txn`SELECT * FROM products WHERE org_id = ${demo}`,
  txn`SELECT * FROM orders WHERE org_id = ${demo}`,
  txn`SELECT * FROM order_items WHERE org_id = ${demo}`,
  txn`SELECT * FROM staging.flat_sales WHERE org_id = ${demo}`,
]);

await sql.transaction((txn) => [
  txn`SELECT set_config('app.tenant_id', ${orgId}, true)`,
  ...(categories as Row[]).map((r) =>
    txn`INSERT INTO categories (org_id, category_id, name) VALUES (${orgId}, ${str(r.category_id)}, ${str(r.name)}) ON CONFLICT DO NOTHING`,
  ),
  ...(customers as Row[]).map((r) =>
    txn`INSERT INTO customers (org_id, customer_id, name, email, city) VALUES (${orgId}, ${str(r.customer_id)}, ${str(r.name)}, ${str(r.email)}, ${str(r.city)}) ON CONFLICT DO NOTHING`,
  ),
  ...(products as Row[]).map((r) =>
    txn`INSERT INTO products (org_id, product_id, category_id, name, list_price) VALUES (${orgId}, ${str(r.product_id)}, ${str(r.category_id)}, ${str(r.name)}, ${num(r.list_price)}) ON CONFLICT DO NOTHING`,
  ),
  ...(orders as Row[]).map((r) =>
    txn`INSERT INTO orders (org_id, order_id, customer_id, order_date) VALUES (${orgId}, ${str(r.order_id)}, ${str(r.customer_id)}, ${dateStr(r.order_date)}) ON CONFLICT DO NOTHING`,
  ),
  ...(items as Row[]).map((r) =>
    txn`INSERT INTO order_items (org_id, order_id, product_id, quantity, unit_price) VALUES (${orgId}, ${str(r.order_id)}, ${str(r.product_id)}, ${num(r.quantity)}, ${num(r.unit_price)}) ON CONFLICT DO NOTHING`,
  ),
  ...(flat as Row[]).map((r) =>
    txn`INSERT INTO staging.flat_sales (org_id, order_id, order_date, customer_name, customer_email, customer_city, product_names, category, unit_price, quantity)
        VALUES (${orgId}, ${str(r.order_id)}, ${dateStr(r.order_date)}, ${str(r.customer_name)}, ${str(r.customer_email)}, ${str(r.customer_city)}, ${str(r.product_names)}, ${str(r.category)}, ${num(r.unit_price)}, ${num(r.quantity)}) ON CONFLICT DO NOTHING`,
  ),
]);

console.log(`Seeded demo sales into organization ${orgId}.`);
