import { Client } from "pg";
import { forTenant, type Queryable } from "../src/db/pg-client";
import { listOrders, salesSummary, insertOrder } from "../src/db/queries";

const appUrl = process.env.DEV_NEON_URL as string;
const ownerUrl = process.env.DEV_NEON_MIGRATIONS_URL as string;
const org = process.env.SEED_ORG_ID as string;

const owner = new Client({ connectionString: ownerUrl });
await owner.connect();
await owner.query("SELECT set_config('app.tenant_id', $1, false)", [org]);
const customerId = (await owner.query("SELECT customer_id FROM customers WHERE org_id = $1 LIMIT 1", [org])).rows[0]?.customer_id as string;
const productId = (await owner.query("SELECT product_id FROM products WHERE org_id = $1 LIMIT 1", [org])).rows[0]?.product_id as string;
await owner.end();
if (!customerId || !productId) throw new Error("no seeded customer/product for live tool test");

const client = new Client({ connectionString: appUrl }) as Queryable;
await (client as unknown as Client).connect();
try {
  const page = await forTenant(client, org, (tx) => listOrders(tx, org, { limit: 5 }));
  console.log("list_orders items:", page.items.length);

  const summary = await forTenant(client, org, (tx) => salesSummary(tx, org, "customer"));
  console.log("get_sales_summary rows:", summary.length);

  const orderId = await forTenant(client, org, (tx) =>
    insertOrder(tx, org, { customerId, items: [{ productId, quantity: 1 }] }),
  );
  console.log("create_order id:", orderId);
} finally {
  await (client as unknown as Client).end();
}
