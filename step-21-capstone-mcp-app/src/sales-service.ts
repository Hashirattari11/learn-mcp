import { z } from "zod";
import { forTenant, getTenantClient, type DbEnv, type Queryable } from "./db/pg-client";
import type { TenantContext } from "./tenant";
import { InventoryError, requireStaff } from "./inventory-service";

// Customer sales orders (distinct from supplier purchase orders).
// Stock effects: confirm reserves, ship deducts + records one movement per
// product, cancel releases the reservation. Manual items never touch stock.

const customerSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(200).optional(),
  phone: z.string().trim().max(60).optional(),
  address: z.string().trim().max(500).optional(),
});

const salesItemSchema = z.object({
  productId: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(200).optional(),
  sku: z.string().trim().max(80).optional(),
  quantity: z.number().int().positive().max(100000),
  unitPriceCents: z.number().int().min(0).max(100000000),
}).refine((v) => Boolean(v.productId || v.name), { message: "Each item needs an existing productId or a manual item name." });

const createSalesOrderSchema = z.object({
  soNumber: z.string().trim().min(1).max(80).optional(),
  customerId: z.string().uuid().optional(),
  customerName: z.string().trim().min(1).max(200).optional(),
  customerEmail: z.string().trim().email().max(200).optional(),
  customerPhone: z.string().trim().max(60).optional(),
  shipTo: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(2000).optional(),
  discountCents: z.number().int().min(0).max(100000000).optional(),
  taxCents: z.number().int().min(0).max(100000000).optional(),
  items: z.array(salesItemSchema).min(1).max(100),
});

const updateStatusSchema = z.object({
  status: z.enum(["confirmed", "processing", "ready_to_ship", "shipped", "delivered", "cancelled", "fulfilled"]),
  note: z.string().trim().max(1000).optional(),
});

// Documented state machine. 'fulfilled' is a legacy terminal state kept for
// orders created before the shipping states existed.
export const ALLOWED_ORDER_TRANSITIONS: Record<string, string[]> = {
  draft: ["confirmed", "cancelled"],
  confirmed: ["processing", "ready_to_ship", "shipped", "fulfilled", "cancelled"],
  processing: ["ready_to_ship", "shipped", "cancelled"],
  ready_to_ship: ["shipped", "cancelled"],
  shipped: ["delivered"],
  fulfilled: ["delivered"],
  delivered: [],
  cancelled: [],
};

const RESERVED_STATUSES = new Set(["confirmed", "processing", "ready_to_ship"]);
const SHIPPED_STATUSES = new Set(["shipped", "fulfilled"]);

async function tx<T>(env: DbEnv, ctx: TenantContext, fn: (q: Queryable) => Promise<T>): Promise<T> {
  requireStaff(ctx);
  const client = await getTenantClient(env, ctx.tier);
  const requireSafeRole = String((env as any).REQUIRE_SAFE_DB_ROLE ?? "") === "true";
  return forTenant(client, ctx.orgId, fn, { requireSafeRole });
}

export async function listCustomers(env: DbEnv, ctx: TenantContext, opts: { search?: string; limit?: number } = {}) {
  return tx(env, ctx, async (db) => {
    const params: unknown[] = [];
    const where: string[] = [];
    if (opts.search) { params.push(`%${opts.search}%`); where.push(`(name ILIKE $${params.length} OR COALESCE(email,'') ILIKE $${params.length})`); }
    params.push(Math.min(Math.max(opts.limit ?? 100, 1), 200));
    const r = await db.query(`SELECT * FROM customers ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY created_at DESC LIMIT $${params.length}`, params);
    return r.rows;
  });
}

export async function createCustomer(env: DbEnv, ctx: TenantContext, raw: unknown) {
  const input = customerSchema.parse(raw);
  return tx(env, ctx, async (db) => {
    const r = await db.query(
      `INSERT INTO customers (org_id, customer_id, name, email, phone, address) VALUES ($1, gen_random_uuid(), $2,$3,$4,$5) RETURNING *`,
      [ctx.orgId, input.name, input.email ?? null, input.phone ?? null, input.address ?? null],
    );
    return r.rows[0];
  });
}

export async function listSalesOrders(env: DbEnv, ctx: TenantContext, opts: { status?: string; search?: string; limit?: number } = {}) {
  return tx(env, ctx, async (db) => {
    const params: unknown[] = [];
    const where: string[] = [];
    if (opts.status) { params.push(opts.status); where.push(`so.status = $${params.length}`); }
    if (opts.search) { params.push(`%${opts.search}%`); where.push(`(so.so_number ILIKE $${params.length} OR COALESCE(c.name,'') ILIKE $${params.length})`); }
    params.push(Math.min(Math.max(opts.limit ?? 100, 1), 200));
    const r = await db.query(
      `SELECT so.*, c.name AS customer_name,
         COALESCE((SELECT SUM(line_total_cents)::int FROM sales_order_items soi WHERE soi.so_id = so.so_id),0) AS total_cents,
         COALESCE((SELECT COUNT(*)::int FROM sales_order_items soi WHERE soi.so_id = so.so_id),0) AS item_count
       FROM sales_orders so LEFT JOIN customers c ON c.customer_id = so.customer_id
       ${where.length ? "WHERE " + where.join(" AND ") : ""}
       ORDER BY so.created_at DESC LIMIT $${params.length}`,
      params,
    );
    return r.rows;
  });
}

async function getSalesOrderFromDb(db: Queryable, soId: string) {
  const r = await db.query(
    `SELECT so.*, c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone
     FROM sales_orders so LEFT JOIN customers c ON c.customer_id = so.customer_id WHERE so.so_id = $1`, [soId]);
  if (!r.rows.length) throw new InventoryError("NOT_FOUND", "Sales order not found.", true);
  const items = await db.query(
    `SELECT soi.*, p.name AS product_name, p.sku AS product_sku FROM sales_order_items soi
     LEFT JOIN products p ON p.product_id = soi.product_id WHERE soi.so_id = $1
     ORDER BY COALESCE(soi.item_name, p.name) ASC`, [soId]);
  const history = await db.query(
    `SELECT from_status, to_status, note, changed_by_user_id, created_at
     FROM sales_order_status_history WHERE so_id = $1 ORDER BY created_at ASC`, [soId]);
  const movements = await db.query(
    `SELECT movement_id, product_id, movement_type, quantity, reference_type, reference_id, note, occurred_at
     FROM stock_movements WHERE reference_type = 'sales_order' AND reference_id = $1 ORDER BY occurred_at ASC`, [soId]);
  const subtotal = (items.rows as any[]).reduce((s, it) => s + Number(it.line_total_cents || 0), 0);
  const so: any = r.rows[0];
  const total = Math.max(0, subtotal - Number(so.discount_cents || 0) + Number(so.tax_cents || 0));
  return { ...so, items: items.rows, history: history.rows, stockMovements: movements.rows, subtotal_cents: subtotal, total_cents: total };
}

export async function getSalesOrder(env: DbEnv, ctx: TenantContext, soId: string) {
  return tx(env, ctx, async (db) => getSalesOrderFromDb(db, soId));
}

type OrderItemInput = z.infer<typeof salesItemSchema>;

async function insertOrderItems(db: Queryable, ctx: TenantContext, soId: string, items: OrderItemInput[]): Promise<void> {
  for (const item of items) {
    let itemName = item.name ?? null;
    let sku = item.sku ?? null;
    let isCatalog = false;
    if (item.productId) {
      const p = await db.query(`SELECT product_id, name, sku FROM products WHERE product_id = $1 AND active = TRUE`, [item.productId]);
      if (!p.rows.length) throw new InventoryError("NOT_FOUND", "Active product not found for this company.", true);
      const prod: any = p.rows[0];
      itemName = prod.name; sku = prod.sku; isCatalog = true;
    }
    await db.query(
      `INSERT INTO sales_order_items (org_id, so_item_id, so_id, product_id, item_name, sku, is_catalog_item, quantity, unit_price_cents)
       VALUES ($1, gen_random_uuid(), $2,$3,$4,$5,$6,$7,$8)`,
      [ctx.orgId, soId, item.productId ?? null, itemName, sku, isCatalog, item.quantity, item.unitPriceCents],
    );
  }
}

const updateSalesOrderSchema = z.object({
  customerId: z.string().uuid().optional(),
  customerName: z.string().trim().min(1).max(200).optional(),
  customerEmail: z.string().trim().email().max(200).optional(),
  customerPhone: z.string().trim().max(60).optional(),
  shipTo: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(2000).optional(),
  discountCents: z.number().int().min(0).max(100000000).optional(),
  taxCents: z.number().int().min(0).max(100000000).optional(),
  items: z.array(salesItemSchema).min(1).max(100).optional(),
});

/** Edits a draft order. Items are replaced atomically; stock is untouched. */
export async function updateSalesOrder(env: DbEnv, ctx: TenantContext, soId: string, raw: unknown) {
  const input = updateSalesOrderSchema.parse(raw);
  return tx(env, ctx, async (db) => {
    const cur = await db.query(`SELECT * FROM sales_orders WHERE so_id = $1 FOR UPDATE`, [soId]);
    if (!cur.rows.length) throw new InventoryError("NOT_FOUND", "Sales order not found.", true);
    const so: any = cur.rows[0];
    if (String(so.status) !== "draft") throw new InventoryError("INVALID_TRANSITION", "Only a draft order can be edited.", true);
    if (so.payment_status === "paid") throw new InventoryError("CONFLICT", "A paid order cannot be edited.", true);
    if (input.customerId) {
      const c = await db.query(`SELECT customer_id FROM customers WHERE customer_id = $1`, [input.customerId]);
      if (!c.rows.length) throw new InventoryError("NOT_FOUND", "Customer not found for this company.", true);
    }
    await db.query(
      `UPDATE sales_orders SET customer_id=COALESCE($2,customer_id), contact_email=COALESCE($3,contact_email),
         contact_phone=COALESCE($4,contact_phone), ship_to=COALESCE($5,ship_to), notes=COALESCE($6,notes),
         discount_cents=COALESCE($7,discount_cents), tax_cents=COALESCE($8,tax_cents), updated_at=now() WHERE so_id=$1`,
      [soId, input.customerId ?? null, input.customerEmail ?? null, input.customerPhone ?? null, input.shipTo ?? null, input.notes ?? null, input.discountCents ?? null, input.taxCents ?? null],
    );
    if (input.items) {
      await db.query(`DELETE FROM sales_order_items WHERE so_id = $1`, [soId]);
      await insertOrderItems(db, ctx, soId, input.items);
    }
    await db.query(
      `INSERT INTO sales_order_status_history (org_id, so_id, from_status, to_status, note, changed_by_user_id) VALUES ($1,$2,'draft','draft',$3,$4)`,
      [ctx.orgId, soId, "Order edited", ctx.userId]);
    return getSalesOrderFromDb(db, soId);
  });
}

export async function createSalesOrder(env: DbEnv, ctx: TenantContext, raw: unknown) {
  const input = createSalesOrderSchema.parse(raw);
  return tx(env, ctx, async (db) => {
    let customerId = input.customerId ?? null;
    if (customerId) {
      const c = await db.query(`SELECT customer_id FROM customers WHERE customer_id = $1`, [customerId]);
      if (!c.rows.length) throw new InventoryError("NOT_FOUND", "Customer not found for this company.", true);
    } else if (input.customerName) {
      // Reuse by email when provided, otherwise create exactly one customer.
      if (input.customerEmail) {
        const existing = await db.query(`SELECT customer_id FROM customers WHERE email = $1 LIMIT 1`, [input.customerEmail]);
        if (existing.rows.length) customerId = (existing.rows[0] as any).customer_id;
      }
      if (!customerId) {
        const created = await db.query(
          `INSERT INTO customers (org_id, customer_id, name, email, phone, address) VALUES ($1, gen_random_uuid(), $2,$3,$4,$5) RETURNING customer_id`,
          [ctx.orgId, input.customerName, input.customerEmail ?? null, input.customerPhone ?? null, input.shipTo ?? null],
        );
        customerId = (created.rows[0] as any).customer_id;
      }
    }

    const soNumber = input.soNumber || `SO-${Date.now().toString(36).toUpperCase()}`;
    const so = await db.query(
      `INSERT INTO sales_orders (org_id, so_id, so_number, customer_id, status, notes, created_by_user_id, contact_email, contact_phone, ship_to, discount_cents, tax_cents)
       VALUES ($1, gen_random_uuid(), $2,$3,'draft',$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [ctx.orgId, soNumber, customerId, input.notes ?? null, ctx.userId, input.customerEmail ?? null, input.customerPhone ?? null, input.shipTo ?? null, input.discountCents ?? 0, input.taxCents ?? 0],
    );
    const soRow: any = so.rows[0];

    await insertOrderItems(db, ctx, soRow.so_id, input.items);
    await db.query(
      `INSERT INTO sales_order_status_history (org_id, so_id, from_status, to_status, note, changed_by_user_id) VALUES ($1,$2,NULL,'draft',$3,$4)`,
      [ctx.orgId, soRow.so_id, "Order created", ctx.userId],
    );
    return getSalesOrderFromDb(db, soRow.so_id);
  });
}

export async function updateSalesOrderStatus(env: DbEnv, ctx: TenantContext, soId: string, raw: unknown) {
  const input = updateStatusSchema.parse(raw);
  return tx(env, ctx, async (db) => {
    const cur = await db.query(`SELECT * FROM sales_orders WHERE so_id = $1 FOR UPDATE`, [soId]);
    if (!cur.rows.length) throw new InventoryError("NOT_FOUND", "Sales order not found.", true);
    const so: any = cur.rows[0];
    const from = String(so.status);
    const to = input.status;
    if (!ALLOWED_ORDER_TRANSITIONS[from]?.includes(to)) {
      throw new InventoryError("INVALID_TRANSITION", `Cannot change sales order from ${from} to ${to}.`, true);
    }
    const items = await db.query(
      `SELECT product_id, quantity, is_catalog_item FROM sales_order_items WHERE so_id = $1 AND product_id IS NOT NULL`, [soId]);

    if (to === "confirmed" && from === "draft") {
      for (const it of items.rows as any[]) {
        const qty = Number(it.quantity);
        await db.query(`INSERT INTO inventory_stock (org_id, stock_id, product_id, location, on_hand)
          VALUES ($1, gen_random_uuid(), $2, 'main', 0) ON CONFLICT (org_id, product_id, location) DO NOTHING`, [ctx.orgId, it.product_id]);
        const r = await db.query(
          `UPDATE inventory_stock SET reserved = reserved + $2, updated_at = now()
           WHERE product_id = $1 AND location = 'main' AND on_hand - reserved >= $2`, [it.product_id, qty]);
        if ((r.rowCount ?? 0) === 0) {
          throw new InventoryError("INSUFFICIENT_STOCK", "Not enough available stock to confirm this order. Receive stock or reduce the quantity.", true);
        }
      }
    }

    if (to === "cancelled" && RESERVED_STATUSES.has(from)) {
      for (const it of items.rows as any[]) {
        await db.query(`UPDATE inventory_stock SET reserved = GREATEST(reserved - $2, 0), updated_at = now() WHERE product_id = $1 AND location = 'main'`, [it.product_id, Number(it.quantity)]);
      }
    }

    if (SHIPPED_STATUSES.has(to)) {
      for (const it of items.rows as any[]) {
        const qty = Number(it.quantity);
        const locked = await db.query(`SELECT on_hand FROM inventory_stock WHERE product_id = $1 AND location = 'main' FOR UPDATE`, [it.product_id]);
        const onHand = Number((locked.rows[0] as any)?.on_hand ?? 0);
        if (onHand < qty) throw new InventoryError("INSUFFICIENT_STOCK", `Insufficient stock to ship: on hand ${onHand}, needed ${qty}.`, true);
        await db.query(`UPDATE inventory_stock SET on_hand = on_hand - $2, reserved = GREATEST(reserved - $2, 0), updated_at = now() WHERE product_id = $1 AND location = 'main'`, [it.product_id, qty]);
        // Unique partial index on (org_id, reference_id, product_id) makes this idempotent.
        await db.query(
          `INSERT INTO stock_movements (org_id, movement_id, product_id, movement_type, quantity, reference_type, reference_id, note)
           VALUES ($1, gen_random_uuid(), $2, 'sold', $3, 'sales_order', $4, $5)
           ON CONFLICT (org_id, reference_id, product_id) WHERE reference_type = 'sales_order' AND product_id IS NOT NULL DO NOTHING`,
          [ctx.orgId, it.product_id, qty, soId, `Sales order ${so.so_number} ${to}`]);
      }
    }

    const stampCol = to === "confirmed" ? "confirmed_at" : to === "cancelled" ? "cancelled_at" : SHIPPED_STATUSES.has(to) ? "shipped_at" : to === "delivered" ? "delivered_at" : null;
    await db.query(
      `UPDATE sales_orders SET status = $2, updated_at = now()${stampCol ? `, ${stampCol} = now()` : ""} WHERE so_id = $1`,
      [soId, to]);
    await db.query(
      `INSERT INTO sales_order_status_history (org_id, so_id, from_status, to_status, note, changed_by_user_id) VALUES ($1,$2,$3,$4,$5,$6)`,
      [ctx.orgId, soId, from, to, input.note ?? null, ctx.userId]);
    return getSalesOrderFromDb(db, soId);
  });
}

// Real sales metrics from the tenant's orders (never random or hardcoded).
export async function getSalesSummary(env: DbEnv, ctx: TenantContext, opts: { from?: string; to?: string } = {}) {
  return tx(env, ctx, async (db) => {
    const params: unknown[] = [];
    const where: string[] = [];
    if (opts.from) { params.push(opts.from); where.push(`so.created_at >= $${params.length}::timestamptz`); }
    if (opts.to) { params.push(opts.to); where.push(`so.created_at < $${params.length}::timestamptz`); }
    const filter = where.length ? "WHERE " + where.join(" AND ") : "";
    const totals = await db.query(
      `SELECT so.status, COUNT(*)::int AS orders, COALESCE(SUM((
          SELECT SUM(line_total_cents) FROM sales_order_items soi WHERE soi.so_id = so.so_id
        )),0)::int AS value_cents
       FROM sales_orders so ${filter} GROUP BY so.status`, params);
    const collected = await db.query(
      `SELECT COALESCE(SUM((
          SELECT SUM(line_total_cents) FROM sales_order_items soi WHERE soi.so_id = so.so_id
        )),0)::int AS paid_cents, COUNT(*)::int AS paid_orders
       FROM sales_orders so ${filter ? filter + " AND" : "WHERE"} so.payment_status = 'paid'`, params);
    const recent = await db.query(
      `SELECT so.so_id, so.so_number, so.status, so.payment_status, so.created_at, c.name AS customer_name,
          COALESCE((SELECT SUM(line_total_cents) FROM sales_order_items soi WHERE soi.so_id = so.so_id),0)::int AS total_cents
       FROM sales_orders so LEFT JOIN customers c ON c.customer_id = so.customer_id
       ${filter} ORDER BY so.created_at DESC LIMIT 10`, params);
    const byProduct = await db.query(
      `SELECT COALESCE(soi.item_name, p.name) AS name, COALESCE(soi.sku, p.sku) AS sku,
          SUM(soi.quantity)::int AS quantity, SUM(soi.line_total_cents)::int AS value_cents
       FROM sales_order_items soi
       JOIN sales_orders so ON so.so_id = soi.so_id
       LEFT JOIN products p ON p.product_id = soi.product_id
       ${filter} GROUP BY 1,2 ORDER BY value_cents DESC LIMIT 10`, params);
    return { totals: totals.rows, payments: collected.rows[0], recent: recent.rows, byProduct: byProduct.rows };
  });
}
