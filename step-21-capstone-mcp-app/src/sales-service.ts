import { z } from "zod";
import { forTenant, getTenantClient, type DbEnv, type Queryable } from "./db/pg-client";
import type { TenantContext } from "./tenant";
import { InventoryError, requireStaff } from "./inventory-service";

const customerSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(200).optional(),
  phone: z.string().trim().max(60).optional(),
  address: z.string().trim().max(500).optional(),
});
const salesItemSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.number().int().positive().max(100000),
  unitPriceCents: z.number().int().min(0).max(100000000),
});
const createSalesOrderSchema = z.object({
  soNumber: z.string().trim().min(1).max(80).optional(),
  customerId: z.string().uuid().optional(),
  notes: z.string().trim().max(2000).optional(),
  items: z.array(salesItemSchema).min(1).max(100),
});
const updateStatusSchema = z.object({ status: z.enum(["draft","confirmed","fulfilled","cancelled"]) });

async function tx<T>(env: DbEnv, ctx: TenantContext, fn: (q: Queryable) => Promise<T>): Promise<T> {
  requireStaff(ctx);
  const client = await getTenantClient(env, ctx.tier);
  const requireSafeRole = String((env as any).REQUIRE_SAFE_DB_ROLE ?? "") === "true";
  return forTenant(client, ctx.orgId, fn, { requireSafeRole });
}

export async function listCustomers(env: DbEnv, ctx: TenantContext, opts: { search?: string; limit?: number } = {}) {
  return tx(env, ctx, async (db) => {
    const params: unknown[] = []; const where: string[] = [];
    if (opts.search) { params.push(`%${opts.search}%`); where.push(`(name ILIKE $${params.length} OR COALESCE(email,'') ILIKE $${params.length})`); }
    params.push(Math.min(Math.max(opts.limit ?? 100, 1), 200));
    const r = await db.query(`SELECT * FROM customers ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY created_at DESC LIMIT $${params.length}`, params);
    return r.rows;
  });
}

export async function createCustomer(env: DbEnv, ctx: TenantContext, raw: unknown) {
  const input = customerSchema.parse(raw);
  return tx(env, ctx, async (db) => {
    const r = await db.query(`INSERT INTO customers (org_id, customer_id, name, email, phone, address) VALUES ($1, gen_random_uuid(), $2,$3,$4,$5) RETURNING *`,
      [ctx.orgId, input.name, input.email ?? null, input.phone ?? null, input.address ?? null]);
    return r.rows[0];
  });
}

export async function listSalesOrders(env: DbEnv, ctx: TenantContext, opts: { status?: string; limit?: number } = {}) {
  return tx(env, ctx, async (db) => {
    const params: unknown[] = []; const where: string[] = [];
    if (opts.status) { params.push(opts.status); where.push(`so.status = $${params.length}`); }
    params.push(Math.min(Math.max(opts.limit ?? 100, 1), 200));
    const r = await db.query(`SELECT so.*, c.name AS customer_name,
         COALESCE((SELECT SUM(line_total_cents)::int FROM sales_order_items soi WHERE soi.so_id = so.so_id),0) AS total_cents,
         COALESCE((SELECT COUNT(*)::int FROM sales_order_items soi WHERE soi.so_id = so.so_id),0) AS item_count
       FROM sales_orders so LEFT JOIN customers c ON c.customer_id = so.customer_id
       ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY so.created_at DESC LIMIT $${params.length}`, params);
    return r.rows;
  });
}

async function getSalesOrderFromDb(db: Queryable, soId: string) {
  const r = await db.query(`SELECT so.*, c.name AS customer_name, c.email AS customer_email FROM sales_orders so LEFT JOIN customers c ON c.customer_id = so.customer_id WHERE so.so_id = $1`, [soId]);
  if (!r.rows.length) throw new InventoryError("NOT_FOUND", "Sales order not found.", true);
  const items = await db.query(`SELECT soi.*, p.sku, p.name AS product_name FROM sales_order_items soi LEFT JOIN products p ON p.product_id = soi.product_id WHERE soi.so_id = $1 ORDER BY p.name ASC`, [soId]);
  const total = (items.rows as any[]).reduce((s, it) => s + Number(it.line_total_cents || 0), 0);
  return { ...(r.rows[0] as any), items: items.rows, total_cents: total };
}

export async function getSalesOrder(env: DbEnv, ctx: TenantContext, soId: string) {
  return tx(env, ctx, async (db) => getSalesOrderFromDb(db, soId));
}

export async function createSalesOrder(env: DbEnv, ctx: TenantContext, raw: unknown) {
  const input = createSalesOrderSchema.parse(raw);
  return tx(env, ctx, async (db) => {
    if (input.customerId) {
      const c = await db.query(`SELECT customer_id FROM customers WHERE customer_id = $1`, [input.customerId]);
      if (!c.rows.length) throw new InventoryError("NOT_FOUND", "Customer not found for this company.", true);
    }
    const soNumber = input.soNumber || `SO-${Date.now().toString(36).toUpperCase()}`;
    const so = await db.query(`INSERT INTO sales_orders (org_id, so_id, so_number, customer_id, status, notes, created_by_user_id)
       VALUES ($1, gen_random_uuid(), $2,$3,'draft',$4,$5) RETURNING *`,
      [ctx.orgId, soNumber, input.customerId ?? null, input.notes ?? null, ctx.userId]);
    const soRow: any = so.rows[0];
    for (const item of input.items) {
      const p = await db.query(`SELECT product_id FROM products WHERE product_id = $1 AND active = TRUE`, [item.productId]);
      if (!p.rows.length) throw new InventoryError("NOT_FOUND", "Active product not found for this company.", true);
      await db.query(`INSERT INTO sales_order_items (org_id, so_item_id, so_id, product_id, quantity, unit_price_cents)
         VALUES ($1, gen_random_uuid(), $2,$3,$4,$5)`,
        [ctx.orgId, soRow.so_id, item.productId, item.quantity, item.unitPriceCents]);
    }
    return getSalesOrderFromDb(db, soRow.so_id);
  });
}

export async function updateSalesOrderStatus(env: DbEnv, ctx: TenantContext, soId: string, raw: unknown) {
  const input = updateStatusSchema.parse(raw);
  return tx(env, ctx, async (db) => {
    const cur = await db.query(`SELECT * FROM sales_orders WHERE so_id = $1 FOR UPDATE`, [soId]);
    if (!cur.rows.length) throw new InventoryError("NOT_FOUND", "Sales order not found.", true);
    const so: any = cur.rows[0];
    const from = String(so.status); const to = input.status;
    const allowed: Record<string, string[]> = { draft: ["confirmed","cancelled"], confirmed: ["fulfilled","cancelled"], fulfilled: [], cancelled: [] };
    if (!allowed[from]?.includes(to)) throw new InventoryError("INVALID_TRANSITION", `Cannot change sales order from ${from} to ${to}.`, true);
    if (to === "fulfilled") {
      const items = await db.query(`SELECT soi.product_id, soi.quantity, p.name FROM sales_order_items soi LEFT JOIN products p ON p.product_id=soi.product_id WHERE soi.so_id = $1`, [soId]);
      if (!(items.rows as any[]).length) throw new InventoryError("VALIDATION", "Cannot fulfill a sales order with no items.", true);
      for (const it of items.rows as any[]) {
        await db.query(`INSERT INTO inventory_stock (org_id, stock_id, product_id, location, on_hand)
          VALUES ($1, gen_random_uuid(), $2, 'main', 0) ON CONFLICT (org_id, product_id, location) DO NOTHING`, [ctx.orgId, it.product_id]);
        const locked = await db.query(`SELECT on_hand FROM inventory_stock WHERE product_id = $1 AND location='main' FOR UPDATE`, [it.product_id]);
        const onHand = Number((locked.rows[0] as any)?.on_hand ?? 0);
        const qty = Number(it.quantity);
        if (onHand < qty) throw new InventoryError("INSUFFICIENT_STOCK", `Insufficient stock for ${it.name || 'product'}: on hand ${onHand}, needed ${qty}.`, true);
        await db.query(`UPDATE inventory_stock SET on_hand = on_hand - $2, updated_at = now() WHERE product_id = $1 AND location='main'`, [it.product_id, qty]);
        await db.query(`INSERT INTO stock_movements (org_id, movement_id, product_id, movement_type, quantity, reference_type, reference_id, note)
          VALUES ($1, gen_random_uuid(), $2, 'sold', $3, 'sales_order', $4, $5)`,
          [ctx.orgId, it.product_id, qty, soId, `Sales order ${so.so_number} fulfilled`]);
      }
      await db.query(`UPDATE sales_orders SET status='fulfilled', fulfilled_at=now(), updated_at=now() WHERE so_id=$1`, [soId]);
    } else if (to === "confirmed") {
      await db.query(`UPDATE sales_orders SET status='confirmed', confirmed_at=now(), updated_at=now() WHERE so_id=$1`, [soId]);
    } else if (to === "cancelled") {
      await db.query(`UPDATE sales_orders SET status='cancelled', cancelled_at=now(), updated_at=now() WHERE so_id=$1`, [soId]);
    }
    return getSalesOrderFromDb(db, soId);
  });
}
