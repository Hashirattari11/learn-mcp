import { z } from "zod";
import { forTenant, getTenantClient, type DbEnv, type Queryable } from "./db/pg-client";
import type { TenantContext } from "./tenant";

/** Stockroom Inventory domain errors: safe messages, no DB/internal leakage. */
export class InventoryError extends Error {
  constructor(
    public code: string,
    message: string,
    public recoverable = true,
  ) { super(message); }
}
export function safeError(error: unknown): InventoryError {
  if (error instanceof InventoryError) return error;
  // Zod validation errors are the caller's fault, not an internal failure.
  if (error instanceof z.ZodError) {
    const first = error.issues[0];
    return new InventoryError("VALIDATION", first?.message || "Invalid input.", true);
  }
  // Map common Postgres constraint errors to clear, recoverable responses.
  const pgCode = (error as { code?: unknown } | null)?.code;
  if (pgCode === "23505") return new InventoryError("CONFLICT", "This record already exists.", true);
  if (pgCode === "23514") return new InventoryError("VALIDATION", "The data violates a business rule.", true);
  if (pgCode === "23503") return new InventoryError("VALIDATION", "A related record is missing or still in use.", true);
  return new InventoryError("INTERNAL", "The operation could not be completed. Please try again.", true);
}

const roles = (role: string) => String(role).split(",").map((r) => r.trim().toLowerCase());
export function isManager(ctx: TenantContext): boolean {
  return roles(ctx.role).some((r) => r === "owner" || r === "admin" || r === "manager");
}
export function isStaff(ctx: TenantContext): boolean {
  return roles(ctx.role).some((r) => r === "staff" || r === "member") || isManager(ctx);
}
export function requireManager(ctx: TenantContext): void {
  if (!isManager(ctx)) throw new InventoryError("FORBIDDEN", "Manager or owner permission is required for this action.", true);
}
export function requireStaff(ctx: TenantContext): void {
  if (!isStaff(ctx)) throw new InventoryError("FORBIDDEN", "A company membership is required for this action.", true);
}

// ---------- Validation schemas ----------
export const productCreateSchema = z.object({
  sku: z.string().min(1).max(80),
  name: z.string().min(1).max(200),
  supplierId: z.string().uuid(),
  category: z.string().max(80).optional(),
  unitCostCents: z.number().int().min(0).max(100_000_000),
  sellingPriceCents: z.number().int().min(0).max(100_000_000).optional(),
  reorderPoint: z.number().int().min(0).max(1_000_000).optional(),
  reorderQty: z.number().int().positive().max(1_000_000).optional(),
});
export const productUpdateSchema = productCreateSchema.partial().refine((v) => Object.keys(v).length > 0, "At least one field is required");
export const supplierCreateSchema = z.object({
  supplierCode: z.string().min(1).max(80),
  name: z.string().min(1).max(200),
  contactEmail: z.string().email().max(200).optional(),
  phone: z.string().max(60).optional(),
  termsNote: z.string().max(4000).optional(),
  leadTimeDays: z.number().int().min(0).max(3650).optional(),
});
export const supplierUpdateSchema = supplierCreateSchema.partial().refine((v) => Object.keys(v).length > 0, "At least one field is required");
export const movementSchema = z.object({
  productId: z.string().uuid(),
  movementType: z.enum(["received", "sold", "adjustment"]),
  quantity: z.number().int().refine((q) => q !== 0, "Quantity must be non-zero"),
  note: z.string().max(2000).optional(),
  referenceId: z.string().max(120).optional(),
});
export const purchaseOrderItemSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.number().int().positive().max(100_000),
  unitCostCents: z.number().int().min(0).max(100_000_000).optional(),
});
export const purchaseOrderCreateSchema = z.object({
  supplierId: z.string().uuid(),
  poNumber: z.string().min(1).max(80),
  expectedAt: z.string().datetime().optional(),
  notes: z.string().max(4000).optional(),
  items: z.array(purchaseOrderItemSchema).min(1).max(200),
});
export const purchaseOrderUpdateSchema = z.object({
  poId: z.string().uuid(),
  status: z.enum(["submitted", "approved", "ordered", "received", "cancelled"]).optional(),
  notes: z.string().max(4000).optional(),
  expectedAt: z.string().datetime().nullable().optional(),
  items: z.array(purchaseOrderItemSchema).optional(),
});

export const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  draft: ["submitted", "cancelled"],
  submitted: ["approved", "cancelled"],
  approved: ["ordered", "cancelled"],
  ordered: ["received", "cancelled"],
  received: [],
  cancelled: [],
};
export function canTransition(from: string, to: string): boolean {
  return (ALLOWED_TRANSITIONS[from] ?? []).includes(to);
}

export function computeOrderTotalCents(items: Array<{ quantity: number; unitCostCents: number }>): number {
  return items.reduce((sum, i) => sum + i.quantity * i.unitCostCents, 0);
}
export function movementDelta(type: string, quantity: number): number {
  if (type === "received") return Math.abs(quantity);
  if (type === "sold") return -Math.abs(quantity);
  return quantity; // adjustment uses signed quantity
}

// The API/UI say "adjustment"; the stock_movements CHECK constraint stores "adjusted".
export function stockMovementDbType(type: string): string {
  return type === "adjustment" ? "adjusted" : type;
}


async function getPurchaseOrderInTx(tx: Queryable, ctx: TenantContext, poId: string) {
  const po = await tx.query(`SELECT po.*, s.name AS supplier_name FROM purchase_orders po LEFT JOIN suppliers s ON s.supplier_id = po.supplier_id WHERE po.po_id = $1`, [poId]);
  if (!po.rows.length) throw new InventoryError("NOT_FOUND", "Purchase order not found for this company.", true);
  const items = await tx.query(`SELECT i.*, p.sku, p.name FROM purchase_order_items i LEFT JOIN products p ON p.product_id = i.product_id WHERE i.po_id = $1 ORDER BY i.created_at`, [poId]);
  return { ...po.rows[0], items: items.rows, total_cents: computeOrderTotalCents(items.rows.map((r: any) => ({ quantity: Number(r.quantity), unitCostCents: Number(r.unit_cost_cents) }))) };
}

async function tenantTx<T>(env: DbEnv, ctx: TenantContext, fn: (tx: Queryable) => Promise<T>): Promise<T> {
  requireStaff(ctx);
  const client = await getTenantClient(env, ctx.tier);
  const requireSafeRole = String((env as any).REQUIRE_SAFE_DB_ROLE ?? "") === "true";
  return forTenant(client, ctx.orgId, fn, { requireSafeRole });
}

// ---------- Products ----------
export async function listProducts(env: DbEnv, ctx: TenantContext, opts: { search?: string; category?: string; limit?: number; offset?: number; active?: boolean | "all" } = {}) {
  return tenantTx(env, ctx, async (tx) => {
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
    const offset = Math.max(opts.offset ?? 0, 0);
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (opts.active === "all") {
      // no active filter
    } else {
      params.push(opts.active ?? true);
      clauses.push(`active = $${params.length}`);
    }
    if (opts.search) { params.push(`%${opts.search}%`); clauses.push(`(name ILIKE $${params.length} OR sku ILIKE $${params.length})`); }
    if (opts.category) { params.push(opts.category); clauses.push(`category = $${params.length}`); }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    params.push(limit, offset);
    const r = await tx.query(`SELECT product_id, sku, name, category, unit_cost_cents, reorder_point, reorder_qty, active, supplier_id
      FROM products ${where} ORDER BY name LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
    return r.rows;
  });
}
export async function getProduct(env: DbEnv, ctx: TenantContext, productId: string) {
  return tenantTx(env, ctx, async (tx) => {
    const r = await tx.query(`SELECT * FROM products WHERE product_id = $1`, [productId]);
    const row = r.rows[0];
    if (!row) throw new InventoryError("NOT_FOUND", "Product not found for this company.", true);
    return row;
  });
}
export async function createProduct(env: DbEnv, ctx: TenantContext, input: z.infer<typeof productCreateSchema>) {
  requireManager(ctx);
  return tenantTx(env, ctx, async (tx) => {
    const sup = await tx.query(`SELECT 1 FROM suppliers WHERE supplier_id = $1`, [input.supplierId]);
    if (!sup.rows.length) throw new InventoryError("NOT_FOUND", "Supplier not found for this company.", true);
    const dup = await tx.query(`SELECT 1 FROM products WHERE sku = $1`, [input.sku]);
    if (dup.rows.length) throw new InventoryError("CONFLICT", "A product with this SKU already exists.", true);
    const r = await tx.query(`INSERT INTO products (org_id, supplier_id, sku, name, category, unit_cost_cents, selling_price_cents, reorder_point, reorder_qty)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`, [ctx.orgId, input.supplierId, input.sku, input.name, input.category ?? "general", input.unitCostCents, input.sellingPriceCents ?? null, input.reorderPoint ?? 0, input.reorderQty ?? 1]);
    return r.rows[0];
  });
}
export async function updateProduct(env: DbEnv, ctx: TenantContext, productId: string, input: z.infer<typeof productUpdateSchema>) {
  requireManager(ctx);
  return tenantTx(env, ctx, async (tx) => {
    const existing = await tx.query(`SELECT * FROM products WHERE product_id = $1`, [productId]);
    if (!existing.rows.length) throw new InventoryError("NOT_FOUND", "Product not found for this company.", true);
    const allowed: Record<string, string> = { sku: "sku", name: "name", supplierId: "supplier_id", category: "category", unitCostCents: "unit_cost_cents", sellingPriceCents: "selling_price_cents", reorderPoint: "reorder_point", reorderQty: "reorder_qty", active: "active" };
    const fields: string[] = []; const params: unknown[] = [productId];
    for (const [key, column] of Object.entries(allowed)) {
      if (input[key as keyof typeof input] !== undefined) { params.push(input[key as keyof typeof input]); fields.push(`${column} = $${params.length}`); }
    }
    if (!fields.length) throw new InventoryError("VALIDATION", "No updatable fields were supplied.", true);
    params.push(new Date().toISOString());
    const r = await tx.query(`UPDATE products SET ${fields.join(", ")}, updated_at = $${params.length} WHERE product_id = $1 RETURNING *`, params);
    return r.rows[0];
  });
}
export async function deactivateProduct(env: DbEnv, ctx: TenantContext, productId: string) {
  return updateProduct(env, ctx, productId, { active: false } as any);
}

// ---------- Suppliers ----------
export async function listSuppliers(env: DbEnv, ctx: TenantContext, opts: { search?: string; limit?: number; offset?: number } = {}) {
  return tenantTx(env, ctx, async (tx) => {
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
    const params: unknown[] = [];
    let where = "active = TRUE";
    if (opts.search) { params.push(`%${opts.search}%`); where += ` AND (name ILIKE $${params.length} OR supplier_code ILIKE $${params.length})`; }
    params.push(limit, opts.offset ?? 0);
    const r = await tx.query(`SELECT * FROM suppliers WHERE ${where} ORDER BY name LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
    return r.rows;
  });
}
export async function getSupplier(env: DbEnv, ctx: TenantContext, supplierId: string) {
  return tenantTx(env, ctx, async (tx) => {
    const r = await tx.query(`SELECT * FROM suppliers WHERE supplier_id = $1`, [supplierId]);
    const row = r.rows[0];
    if (!row) throw new InventoryError("NOT_FOUND", "Supplier not found for this company.", true);
    return row;
  });
}
export async function createSupplier(env: DbEnv, ctx: TenantContext, input: z.infer<typeof supplierCreateSchema>) {
  requireManager(ctx);
  return tenantTx(env, ctx, async (tx) => {
    const dup = await tx.query(`SELECT 1 FROM suppliers WHERE supplier_code = $1`, [input.supplierCode]);
    if (dup.rows.length) throw new InventoryError("CONFLICT", "A supplier with this code already exists.", true);
    const r = await tx.query(`INSERT INTO suppliers (org_id, supplier_code, name, contact_email, phone, terms_note, lead_time_days)
      VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [ctx.orgId, input.supplierCode, input.name, input.contactEmail ?? null, input.phone ?? null, input.termsNote ?? null, input.leadTimeDays ?? 7]);
    return r.rows[0];
  });
}
export async function updateSupplier(env: DbEnv, ctx: TenantContext, supplierId: string, input: z.infer<typeof supplierUpdateSchema>) {
  requireManager(ctx);
  return tenantTx(env, ctx, async (tx) => {
    const allowed: Record<string, string> = { supplierCode: "supplier_code", name: "name", contactEmail: "contact_email", phone: "phone", termsNote: "terms_note", leadTimeDays: "lead_time_days", active: "active" };
    const fields: string[] = []; const params: unknown[] = [supplierId];
    for (const [key, column] of Object.entries(allowed)) {
      if (input[key as keyof typeof input] !== undefined) { params.push(input[key as keyof typeof input]); fields.push(`${column} = $${params.length}`); }
    }
    if (!fields.length) throw new InventoryError("VALIDATION", "No updatable fields were supplied.", true);
    params.push(new Date().toISOString());
    const r = await tx.query(`UPDATE suppliers SET ${fields.join(", ")}, updated_at = $${params.length} WHERE supplier_id = $1 RETURNING *`, params);
    if (!r.rows.length) throw new InventoryError("NOT_FOUND", "Supplier not found for this company.", true);
    return r.rows[0];
  });
}

// ---------- Stock ----------
export async function listStockLevels(env: DbEnv, ctx: TenantContext, opts: { productId?: string; limit?: number } = {}) {
  return tenantTx(env, ctx, async (tx) => {
    const params: unknown[] = []; let where = "p.active = TRUE";
    if (opts.productId) { params.push(opts.productId); where += ` AND s.product_id = $${params.length}`; }
    params.push(Math.min(Math.max(opts.limit ?? 100, 1), 200));
    const r = await tx.query(`SELECT s.stock_id, s.product_id, s.location, s.on_hand, s.reserved, p.sku, p.name, p.reorder_point
      FROM inventory_stock s JOIN products p ON p.product_id = s.product_id
      WHERE ${where} ORDER BY p.name LIMIT $${params.length}`, params);
    return r.rows;
  });
}
export async function getLowStockProducts(env: DbEnv, ctx: TenantContext, opts: { limit?: number } = {}) {
  return tenantTx(env, ctx, async (tx) => {
    const params = [Math.min(Math.max(opts.limit ?? 100, 1), 200)];
    const r = await tx.query(`SELECT p.product_id, p.sku, p.name, p.reorder_point, p.reorder_qty, p.supplier_id,
        COALESCE(SUM(s.on_hand),0)::int AS on_hand,
        GREATEST(p.reorder_point - COALESCE(SUM(s.on_hand),0),0) AS suggested_order_qty
      FROM products p LEFT JOIN inventory_stock s ON s.product_id = p.product_id
      WHERE p.active = TRUE GROUP BY p.product_id, p.sku, p.name, p.reorder_point, p.reorder_qty, p.supplier_id
      HAVING COALESCE(SUM(s.on_hand),0) <= p.reorder_point
      ORDER BY suggested_order_qty DESC LIMIT $1`, params);
    return r.rows;
  });
}
/**
 * Reorder suggestions. Documented rule:
 *   deficit   = reorder_point - on_hand - on_order (open POs)
 *   suggested = deficit <= 0 ? 0 : max(reorder_qty, deficit)
 * On-order quantity comes from submitted/approved/ordered/partially received POs.
 * These are suggestions only: creating a PO requires explicit approval.
 */
export async function getReorderSuggestions(env: DbEnv, ctx: TenantContext, opts: { limit?: number } = {}) {
  return tenantTx(env, ctx, async (tx) => {
    const limit = Math.min(Math.max(opts.limit ?? 100, 1), 200);
    const r = await tx.query(`
      SELECT p.product_id, p.sku, p.name, p.reorder_point, p.reorder_qty, p.supplier_id, s.name AS supplier_name,
        COALESCE(st.on_hand, 0)::int AS on_hand,
        COALESCE(oo.qty, 0)::int AS on_order,
        GREATEST(p.reorder_point - COALESCE(st.on_hand, 0) - COALESCE(oo.qty, 0), 0)::int AS deficit,
        CASE WHEN p.reorder_point - COALESCE(st.on_hand, 0) - COALESCE(oo.qty, 0) <= 0 THEN 0
             ELSE GREATEST(p.reorder_qty, p.reorder_point - COALESCE(st.on_hand, 0) - COALESCE(oo.qty, 0))::int END AS suggested_qty
      FROM products p
      LEFT JOIN suppliers s ON s.supplier_id = p.supplier_id
      LEFT JOIN (SELECT product_id, SUM(on_hand)::int AS on_hand FROM inventory_stock GROUP BY product_id) st ON st.product_id = p.product_id
      LEFT JOIN (
        SELECT poi.product_id, SUM(poi.quantity - poi.received_quantity)::int AS qty
        FROM purchase_order_items poi JOIN purchase_orders po ON po.po_id = poi.po_id
        WHERE po.status IN ('submitted','approved','ordered','partially_received')
        GROUP BY poi.product_id
      ) oo ON oo.product_id = p.product_id
      WHERE p.active = TRUE AND COALESCE(st.on_hand, 0) <= p.reorder_point
      ORDER BY deficit DESC, p.name ASC
      LIMIT $1`, [limit]);
    return r.rows;
  });
}

export async function recordStockMovement(env: DbEnv, ctx: TenantContext, raw: z.infer<typeof movementSchema>) {
  requireStaff(ctx);
  const input = movementSchema.parse(raw);
  const delta = movementDelta(input.movementType, input.quantity);
  return tenantTx(env, ctx, async (tx) => {
    const product = await tx.query(`SELECT product_id FROM products WHERE product_id = $1 AND active = TRUE`, [input.productId]);
    if (!product.rows.length) throw new InventoryError("NOT_FOUND", "Active product not found for this company.", true);

    // Ensure a stock row exists, then lock it for an atomic check+update.
    await tx.query(`INSERT INTO inventory_stock (org_id, stock_id, product_id, location, on_hand)
      VALUES ($1, gen_random_uuid(), $2, 'main', 0)
      ON CONFLICT (org_id, product_id, location) DO NOTHING`, [ctx.orgId, input.productId]);
    const locked = await tx.query(`SELECT on_hand FROM inventory_stock WHERE product_id = $1 AND location = 'main' FOR UPDATE`, [input.productId]);
    const onHand = Number(locked.rows[0]?.on_hand ?? 0);
    if (onHand + delta < 0) {
      throw new InventoryError("INSUFFICIENT_STOCK", "Insufficient stock: this movement would make on-hand negative.", true);
    }
    await tx.query(`UPDATE inventory_stock SET on_hand = on_hand + $2, updated_at = now() WHERE product_id = $1 AND location = 'main'`,
      [input.productId, delta]);

    const mv = await tx.query(`INSERT INTO stock_movements (org_id, movement_id, product_id, movement_type, quantity, reference_type, reference_id, note)
      VALUES ($1, gen_random_uuid(), $2, $3, $4, 'manual', $5, $6) RETURNING *`,
      [ctx.orgId, input.productId, stockMovementDbType(input.movementType), input.quantity, input.referenceId ?? null, input.note ?? null]);
    return { movement: mv.rows[0], delta };
  });
}
export async function listStockMovements(env: DbEnv, ctx: TenantContext, opts: { productId?: string; movementType?: string; limit?: number } = {}) {
  return tenantTx(env, ctx, async (tx) => {
    const params: unknown[] = []; const clauses: string[] = [];
    if (opts.productId) { params.push(opts.productId); clauses.push(`m.product_id = $${params.length}`); }
    if (opts.movementType) { params.push(stockMovementDbType(opts.movementType)); clauses.push(`m.movement_type = $${params.length}`); }
    params.push(Math.min(Math.max(opts.limit ?? 100, 1), 200));
    const r = await tx.query(`SELECT m.*, p.sku, p.name FROM stock_movements m LEFT JOIN products p ON p.product_id = m.product_id
      ${clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""} ORDER BY m.occurred_at DESC LIMIT $${params.length}`, params);
    return r.rows;
  });
}

export async function getInventoryDashboardSummary(env: DbEnv, ctx: TenantContext, opts: { movementLimit?: number } = {}) {
  return tenantTx(env, ctx, async (tx) => {
    const movementLimit = Math.min(Math.max(opts.movementLimit ?? 5, 1), 20);
    const [products, suppliers, lowStock, openPos, recentMovements, recentPos] = await Promise.all([
      tx.query(`SELECT COUNT(*)::int AS count FROM products WHERE active = TRUE`),
      tx.query(`SELECT COUNT(*)::int AS count FROM suppliers WHERE active = TRUE`),
      tx.query(`SELECT COUNT(*)::int AS count FROM (
        SELECT p.product_id
        FROM products p
        LEFT JOIN inventory_stock s ON s.product_id = p.product_id
        WHERE p.active = TRUE
        GROUP BY p.product_id, p.reorder_point
        HAVING COALESCE(SUM(s.on_hand),0) <= p.reorder_point
      ) t`),
      tx.query(`SELECT COUNT(*)::int AS count FROM purchase_orders WHERE status IN ('draft','submitted','approved','ordered','partially_received')`),
      tx.query(`SELECT m.movement_id, m.product_id, m.movement_type, m.quantity, m.occurred_at, m.created_at, p.name, p.sku
        FROM stock_movements m LEFT JOIN products p ON p.product_id = m.product_id
        ORDER BY m.occurred_at DESC LIMIT $1`, [movementLimit]),
      tx.query(`SELECT po.po_number, s.name AS supplier, po.status,
          COALESCE((SELECT SUM(poi.line_total_cents)::int FROM purchase_order_items poi WHERE poi.po_id = po.po_id), 0) AS total_cents
        FROM purchase_orders po LEFT JOIN suppliers s ON s.supplier_id = po.supplier_id
        ORDER BY po.created_at DESC LIMIT $1`, [movementLimit]),
    ]);

    const lowStockRows = await tx.query(`SELECT p.product_id, p.sku, p.name, p.reorder_point, p.reorder_qty, p.supplier_id,
        COALESCE(SUM(s.on_hand),0)::int AS on_hand,
        GREATEST(p.reorder_point - COALESCE(SUM(s.on_hand),0),0) AS suggested_order_qty
      FROM products p LEFT JOIN inventory_stock s ON s.product_id = p.product_id
      WHERE p.active = TRUE
      GROUP BY p.product_id, p.sku, p.name, p.reorder_point, p.reorder_qty, p.supplier_id
      HAVING COALESCE(SUM(s.on_hand),0) <= p.reorder_point
      ORDER BY suggested_order_qty DESC, p.name ASC
      LIMIT $1`, [movementLimit]);

    return {
      productsCount: Number(products.rows[0]?.count ?? 0),
      suppliersCount: Number(suppliers.rows[0]?.count ?? 0),
      lowStockCount: Number(lowStock.rows[0]?.count ?? 0),
      openPurchaseOrdersCount: Number(openPos.rows[0]?.count ?? 0),
      recentMovements: recentMovements.rows,
      lowStock: lowStockRows.rows,
      recentPurchaseOrders: recentPos.rows,
    };
  });
}

// ---------- Purchase orders ----------
export async function listPurchaseOrders(env: DbEnv, ctx: TenantContext, opts: { status?: string; limit?: number } = {}) {
  return tenantTx(env, ctx, async (tx) => {
    const params: unknown[] = []; let where = "1=1";
    if (opts.status) { params.push(opts.status); where += ` AND status = $${params.length}`; }
    params.push(Math.min(Math.max(opts.limit ?? 100, 1), 200));
    const r = await tx.query(`SELECT po.*, s.name AS supplier_name FROM purchase_orders po LEFT JOIN suppliers s ON s.supplier_id = po.supplier_id
      WHERE ${where} ORDER BY po.created_at DESC LIMIT $${params.length}`, params);
    return r.rows;
  });
}
export async function getPurchaseOrder(env: DbEnv, ctx: TenantContext, poId: string) {
  return tenantTx(env, ctx, async (tx) => {
    const po = await tx.query(`SELECT po.*, s.name AS supplier_name FROM purchase_orders po LEFT JOIN suppliers s ON s.supplier_id = po.supplier_id WHERE po.po_id = $1`, [poId]);
    if (!po.rows.length) throw new InventoryError("NOT_FOUND", "Purchase order not found for this company.", true);
    const items = await tx.query(`SELECT i.*, p.sku, p.name FROM purchase_order_items i LEFT JOIN products p ON p.product_id = i.product_id WHERE i.po_id = $1 ORDER BY i.created_at`, [poId]);
    return { ...po.rows[0], items: items.rows, total_cents: computeOrderTotalCents(items.rows.map((r: any) => ({ quantity: Number(r.quantity), unitCostCents: Number(r.unit_cost_cents) }))) };
  });
}
export async function createPurchaseOrder(env: DbEnv, ctx: TenantContext, raw: z.infer<typeof purchaseOrderCreateSchema>) {
  requireManager(ctx);
  const input = purchaseOrderCreateSchema.parse(raw);
  return tenantTx(env, ctx, async (tx) => {
    const supplier = await tx.query(`SELECT 1 FROM suppliers WHERE supplier_id = $1 AND active = TRUE`, [input.supplierId]);
    if (!supplier.rows.length) throw new InventoryError("NOT_FOUND", "Supplier not found for this company.", true);
    const dup = await tx.query(`SELECT 1 FROM purchase_orders WHERE po_number = $1`, [input.poNumber]);
    if (dup.rows.length) throw new InventoryError("CONFLICT", "A purchase order with this number already exists.", true);
    const priced: Array<{ productId: string; quantity: number; unitCostCents: number }> = [];
    for (const item of input.items) {
      const p = await tx.query(`SELECT unit_cost_cents FROM products WHERE product_id = $1 AND active = TRUE`, [item.productId]);
      if (!p.rows.length) throw new InventoryError("NOT_FOUND", "A product in this order was not found for this company.", true);
      const unit = item.unitCostCents ?? Number(p.rows[0].unit_cost_cents);
      if (!Number.isInteger(unit) || unit < 0) throw new InventoryError("VALIDATION", "Invalid unit cost.", true);
      priced.push({ productId: item.productId, quantity: item.quantity, unitCostCents: unit });
    }
    // Merge repeated product lines: the items table is unique per (po, product).
    const merged = new Map<string, { productId: string; quantity: number; unitCostCents: number }>();
    for (const item of priced) {
      const existing = merged.get(item.productId);
      if (existing) { existing.quantity += item.quantity; }
      else merged.set(item.productId, { ...item });
    }
    const lines = [...merged.values()];
    const po = await tx.query(`INSERT INTO purchase_orders (org_id, supplier_id, po_number, expected_at, notes, created_by_user_id)
      VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`, [ctx.orgId, input.supplierId, input.poNumber, input.expectedAt ?? null, input.notes ?? null, ctx.userId]);
    const poId = po.rows[0].po_id as string;
    for (const item of lines) {
      await tx.query(`INSERT INTO purchase_order_items (org_id, po_item_id, po_id, product_id, quantity, unit_cost_cents)
        VALUES ($1, gen_random_uuid(), $2, $3, $4, $5)`, [ctx.orgId, poId, item.productId, item.quantity, item.unitCostCents]);
    }
    return { ...po.rows[0], total_cents: computeOrderTotalCents(priced), items: lines.length };
  });
}
export async function addPurchaseOrderItems(env: DbEnv, ctx: TenantContext, poId: string, items: z.infer<typeof purchaseOrderItemSchema>[]) {
  requireManager(ctx);
  return tenantTx(env, ctx, async (tx) => {
    const po = await tx.query(`SELECT status FROM purchase_orders WHERE po_id = $1`, [poId]);
    if (!po.rows.length) throw new InventoryError("NOT_FOUND", "Purchase order not found for this company.", true);
    if (po.rows[0].status !== "draft") throw new InventoryError("INVALID_TRANSITION", "Items can only be added to a draft purchase order.", true);
    for (const item of items) {
      const p = await tx.query(`SELECT unit_cost_cents FROM products WHERE product_id = $1 AND active = TRUE`, [item.productId]);
      if (!p.rows.length) throw new InventoryError("NOT_FOUND", "A product in this order was not found for this company.", true);
      await tx.query(`INSERT INTO purchase_order_items (org_id, po_item_id, po_id, product_id, quantity, unit_cost_cents)
        VALUES ($1, gen_random_uuid(), $2, $3, $4, $5)
        ON CONFLICT (org_id, po_id, product_id) DO UPDATE SET quantity = purchase_order_items.quantity + EXCLUDED.quantity`,
        [ctx.orgId, poId, item.productId, item.quantity, item.unitCostCents ?? Number(p.rows[0].unit_cost_cents)]);
    }
    return getPurchaseOrderInTx(tx, ctx, poId);
  });
}
export const receivePurchaseOrderSchema = z.object({
  items: z.array(z.object({
    poItemId: z.string().uuid(),
    quantity: z.number().int().positive().max(1_000_000),
  })).min(1).max(200),
});

/** Records received quantities: stock-in once per received unit, then updates PO status. */
export async function receivePurchaseOrder(env: DbEnv, ctx: TenantContext, poId: string, raw: z.infer<typeof receivePurchaseOrderSchema>) {
  requireManager(ctx);
  const input = receivePurchaseOrderSchema.parse(raw);
  return tenantTx(env, ctx, async (tx) => {
    const poRes = await tx.query(`SELECT * FROM purchase_orders WHERE po_id = $1 FOR UPDATE`, [poId]);
    const po: any = poRes.rows[0];
    if (!po) throw new InventoryError("NOT_FOUND", "Purchase order not found for this company.", true);
    if (!["submitted", "approved", "ordered", "partially_received"].includes(String(po.status))) {
      throw new InventoryError("INVALID_TRANSITION", "Only a submitted, approved, ordered or partially received purchase order can be received.", true);
    }
    for (const line of input.items) {
      const itemRes = await tx.query(`SELECT * FROM purchase_order_items WHERE po_item_id = $1 AND po_id = $2 FOR UPDATE`, [line.poItemId, poId]);
      const item: any = itemRes.rows[0];
      if (!item) throw new InventoryError("NOT_FOUND", "A purchase-order item was not found on this order.", true);
      const remaining = Number(item.quantity) - Number(item.received_quantity);
      if (line.quantity > remaining) {
        throw new InventoryError("VALIDATION", `Cannot receive ${line.quantity}; only ${remaining} remaining on this line.`, true);
      }
      await tx.query(`INSERT INTO inventory_stock (org_id, stock_id, product_id, location, on_hand)
        VALUES ($1, gen_random_uuid(), $2, 'main', 0) ON CONFLICT (org_id, product_id, location) DO NOTHING`, [ctx.orgId, item.product_id]);
      await tx.query(`UPDATE inventory_stock SET on_hand = on_hand + $2, updated_at = now() WHERE product_id = $1 AND location = 'main'`, [item.product_id, line.quantity]);
      await tx.query(`INSERT INTO stock_movements (org_id, movement_id, product_id, movement_type, quantity, reference_type, reference_id, note)
        VALUES ($1, gen_random_uuid(), $2, 'received', $3, 'purchase_order', $4, $5)`, [ctx.orgId, item.product_id, line.quantity, poId, `Received on ${po.po_number}`]);
      await tx.query(`UPDATE purchase_order_items SET received_quantity = received_quantity + $2 WHERE po_item_id = $1`, [line.poItemId, line.quantity]);
    }
    const openRes = await tx.query(`SELECT COUNT(*)::int AS n FROM purchase_order_items WHERE po_id = $1 AND received_quantity < quantity`, [poId]);
    const fully = Number((openRes.rows[0] as any)?.n ?? 0) === 0;
    await tx.query(`UPDATE purchase_orders SET status = $2, received_at = CASE WHEN $3 THEN now() ELSE received_at END, updated_at = now() WHERE po_id = $1`, [poId, fully ? "received" : "partially_received", fully]);
    return getPurchaseOrderInTx(tx, ctx, poId);
  });
}

export async function updatePurchaseOrder(env: DbEnv, ctx: TenantContext, raw: z.infer<typeof purchaseOrderUpdateSchema>) {
  requireManager(ctx);
  const input = purchaseOrderUpdateSchema.parse(raw);
  if (input.status === "cancelled" && input.items?.length) throw new InventoryError("INVALID_TRANSITION", "Cannot add items while cancelling an order.", true);
  return tenantTx(env, ctx, async (tx) => {
    const po = await tx.query(`SELECT * FROM purchase_orders WHERE po_id = $1`, [input.poId]);
    if (!po.rows.length) throw new InventoryError("NOT_FOUND", "Purchase order not found for this company.", true);
    const current = String(po.rows[0].status);
    if (input.status === "cancelled" && current === "cancelled") throw new InventoryError("INVALID_TRANSITION", "Purchase order is already cancelled.", true);
    if (input.status && input.status !== current && !canTransition(current, input.status)) {
      throw new InventoryError("INVALID_TRANSITION", `Cannot change purchase order status from ${current} to ${input.status}.`, true);
    }
    const fields: string[] = []; const params: unknown[] = [input.poId];
    if (input.status) { params.push(input.status); fields.push(`status = $${params.length}`); }
    if (input.notes !== undefined) { params.push(input.notes); fields.push(`notes = $${params.length}`); }
    if (input.expectedAt !== undefined) { params.push(input.expectedAt); fields.push(`expected_at = $${params.length}`); }
    if (input.status === "approved" || input.status === "received") { params.push(ctx.userId); fields.push(`approved_by_user_id = $${params.length}`); }
    if (fields.length) {
      params.push(new Date().toISOString());
      await tx.query(`UPDATE purchase_orders SET ${fields.join(", ")}, updated_at = $${params.length} WHERE po_id = $1`, params);
    }
    if (input.items?.length) {
      if (current !== "draft") throw new InventoryError("INVALID_TRANSITION", "Items can only be added to a draft purchase order.", true);
      for (const item of input.items) {
        const p = await tx.query(`SELECT unit_cost_cents FROM products WHERE product_id = $1 AND active = TRUE`, [item.productId]);
        if (!p.rows.length) throw new InventoryError("NOT_FOUND", "A product in this order was not found for this company.", true);
        await tx.query(`INSERT INTO purchase_order_items (org_id, po_item_id, po_id, product_id, quantity, unit_cost_cents)
          VALUES ($1, gen_random_uuid(), $2, $3, $4, $5)
          ON CONFLICT (org_id, po_id, product_id) DO UPDATE SET quantity = purchase_order_items.quantity + EXCLUDED.quantity`,
          [ctx.orgId, input.poId, item.productId, item.quantity, item.unitCostCents ?? Number(p.rows[0].unit_cost_cents)]);
      }
    }
    return getPurchaseOrderInTx(tx, ctx, input.poId);
  });
}
