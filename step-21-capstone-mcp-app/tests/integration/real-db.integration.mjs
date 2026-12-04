/**
 * Real PostgreSQL integration verification for Step 21 (Phase 9A).
 * GATED: requires TEST_DATABASE_URL. Does NOT run in default vitest suite.
 *
 * Run manually (authorized isolated DB only):
 *   TEST_DATABASE_URL=postgres://... node --import tsx tests/integration/real-db.integration.mjs
 *
 * Safety: refuses URLs containing "prod"/"production".
 */
import { Client } from "pg";
import fs from "node:fs";
import path from "node:path";

const TEST_DB = process.env.TEST_DATABASE_URL;
if (!TEST_DB) {
  console.log("SKIP: TEST_DATABASE_URL not set. Real PostgreSQL verification BLOCKED/NOT RUN.");
  process.exit(0);
}
const lower = TEST_DB.toLowerCase();
if (lower.includes("prod") || lower.includes("production")) {
  console.error("REFUSED: TEST_DATABASE_URL looks like production.");
  process.exit(2);
}

function ok(name, cond) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${name}`);
  console.log(`PASS: ${name}`);
}

async function main() {
  const client = new Client({ connectionString: TEST_DB });
  await client.connect();
  const schema = `step21_test_${Date.now()}`;
  const orgA = "org_acme";
  const orgB = "org_north";
  try {
    await client.query(`CREATE SCHEMA ${schema};`);
    await client.query(`SET search_path TO ${schema}, public;`);
    const dir = path.resolve(process.cwd(), "db/migrations");
    for (const f of ["001_base.sql", "002_inventory_3nf.sql", "003_seed_two_companies.sql"]) {
      await client.query(fs.readFileSync(path.join(dir, f), "utf8"));
    }
    console.log("Migrations applied.");

    const rls = await client.query(`SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=$1 AND c.relname IN ('company_settings','suppliers','products','inventory_stock','stock_movements','purchase_orders','purchase_order_items') ORDER BY c.relname`, [schema]);
    ok("tenant tables found", rls.rows.length >= 7);
    for (const r of rls.rows) { ok(`RLS enabled+forced ${r.relname}`, r.relrowsecurity === true && r.relforcerowsecurity === true); }

    // overlapping SKU in org B
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [orgB]);
    const supB = await client.query("SELECT supplier_id FROM suppliers LIMIT 1");
    const ins = await client.query(`INSERT INTO products (org_id, sku, name, unit_cost_cents, reorder_point, reorder_qty, supplier_id, active) VALUES ($1,'SKU-OVERLAP','North Overlap',100,1,1,$2,true) RETURNING product_id`, [orgB, supB.rows[0].supplier_id]);
    await client.query("COMMIT");
    const bProductId = ins.rows[0].product_id;

    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [orgA]);
    const aRows = await client.query("SELECT product_id, org_id FROM products");
    ok("org A reads only own rows", aRows.rows.every(r => r.org_id === orgA));
    ok("org A cannot see org B overlapping SKU row", !aRows.rows.find(r => r.product_id === bProductId));
    const upd = await client.query("UPDATE products SET name='HACK' WHERE product_id=$1 RETURNING product_id", [bProductId]);
    ok("org A cannot update org B row", upd.rowCount === 0);
    await client.query("ROLLBACK");

    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', '', true)");
    const none = await client.query("SELECT * FROM products");
    ok("missing tenant context returns no rows", none.rows.length === 0);
    await client.query("ROLLBACK");

    // transaction rollback / no partial writes (raw SQL movement simulation)
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [orgA]);
    const p = await client.query("SELECT product_id FROM products LIMIT 1");
    const productId = p.rows[0].product_id;
    const before = await client.query("SELECT COUNT(*)::int AS c FROM stock_movements WHERE product_id=$1", [productId]);
    await client.query("INSERT INTO stock_movements (org_id, product_id, movement_type, quantity, quantity_delta, reason) VALUES ($1,$2,'receive',5,5,'test')", [orgA, productId]);
    await client.query("ROLLBACK");
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [orgA]);
    const after = await client.query("SELECT COUNT(*)::int AS c FROM stock_movements WHERE product_id=$1", [productId]);
    await client.query("ROLLBACK");
    ok("rollback leaves no partial movement", Number(after.rows[0].c) === Number(before.rows[0].c));

    console.log("REAL POSTGRESQL VERIFICATION: PASS (basic checks)");
  } finally {
    try { await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE;`); } catch {}
    await client.end();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
