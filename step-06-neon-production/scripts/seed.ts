import { neon } from "@neondatabase/serverless";

const url = process.env.DEV_NEON_URL ?? process.env.NEON_URL;
const orgId = process.env.SEED_ORG_ID;

if (!url) {
  throw new Error("DEV_NEON_URL is not set. Add it to your gitignored .dev.vars.");
}
if (!orgId) {
  throw new Error(
    "SEED_ORG_ID is not set. Find your organization id in the D1 member table, then add it to .dev.vars.",
  );
}

const sql = neon(url);
const demo = "org_demo";

// Copy every demo row to the signed-in user's own company. All primary keys
// include org_id, so the same IDs can be reused safely in another company.
await sql`INSERT INTO staging.flat_sales
  (org_id, order_id, order_date, customer_name, customer_email, customer_city,
   product_names, category, unit_price, quantity)
  SELECT ${orgId}, order_id, order_date, customer_name, customer_email,
         customer_city, product_names, category, unit_price, quantity
  FROM staging.flat_sales WHERE org_id = ${demo}
  ON CONFLICT DO NOTHING`;

await sql`INSERT INTO staging.flat_sales_1nf
  (org_id, order_id, order_date, customer_name, customer_email, customer_city,
   product_name, category, unit_price, quantity)
  SELECT ${orgId}, order_id, order_date, customer_name, customer_email,
         customer_city, product_name, category, unit_price, quantity
  FROM staging.flat_sales_1nf WHERE org_id = ${demo}
  ON CONFLICT DO NOTHING`;

await sql`INSERT INTO staging.sales_2nf_orders
  (org_id, order_id, order_date, customer_name, customer_email, customer_city)
  SELECT ${orgId}, order_id, order_date, customer_name, customer_email, customer_city
  FROM staging.sales_2nf_orders WHERE org_id = ${demo}
  ON CONFLICT DO NOTHING`;

await sql`INSERT INTO staging.sales_2nf_lines
  (org_id, order_id, product_name, category, unit_price, quantity)
  SELECT ${orgId}, order_id, product_name, category, unit_price, quantity
  FROM staging.sales_2nf_lines WHERE org_id = ${demo}
  ON CONFLICT DO NOTHING`;

await sql`INSERT INTO categories (org_id, category_id, name)
  SELECT ${orgId}, category_id, name FROM categories WHERE org_id = ${demo}
  ON CONFLICT DO NOTHING`;

await sql`INSERT INTO customers (org_id, customer_id, name, email, city)
  SELECT ${orgId}, customer_id, name, email, city FROM customers WHERE org_id = ${demo}
  ON CONFLICT DO NOTHING`;

await sql`INSERT INTO products (org_id, product_id, category_id, name, list_price)
  SELECT ${orgId}, product_id, category_id, name, list_price FROM products WHERE org_id = ${demo}
  ON CONFLICT DO NOTHING`;

await sql`INSERT INTO orders (org_id, order_id, customer_id, order_date)
  SELECT ${orgId}, order_id, customer_id, order_date FROM orders WHERE org_id = ${demo}
  ON CONFLICT DO NOTHING`;

await sql`INSERT INTO order_items (org_id, order_id, product_id, quantity, unit_price)
  SELECT ${orgId}, order_id, product_id, quantity, unit_price FROM order_items WHERE org_id = ${demo}
  ON CONFLICT DO NOTHING`;

console.log(`Seeded demo sales into organization ${orgId}.`);
