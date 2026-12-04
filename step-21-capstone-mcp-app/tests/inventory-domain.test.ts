import { describe, expect, it } from "vitest";
import { registerInventoryTools } from "../src/inventory-tools";
import {
  InventoryError, canTransition, computeOrderTotalCents, movementDelta,
  createProduct, updateProduct, getProduct, listProducts,
  createSupplier, updateSupplier, getSupplier,
  recordStockMovement, listStockMovements, getLowStockProducts,
  createPurchaseOrder, getPurchaseOrder, updatePurchaseOrder,
  productCreateSchema, movementSchema, purchaseOrderCreateSchema,
} from "../src/inventory-service";

type Row = Record<string, any>;
const UUID = {
  supplierA: "11111111-1111-4111-8111-111111111111",
  supplierB: "22222222-2222-4222-8222-222222222221",
  productA: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  productB: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
};

class FakeDb {
  currentOrg = "";
  suppliers: Row[] = [
    { org_id: "org_a", supplier_id: UUID.supplierA, supplier_code: "SUP-A", name: "Supplier A", active: true, lead_time_days: 7 },
    { org_id: "org_b", supplier_id: UUID.supplierB, supplier_code: "SUP-B", name: "Supplier B", active: true, lead_time_days: 7 },
  ];
  products: Row[] = [
    { org_id: "org_a", product_id: UUID.productA, supplier_id: UUID.supplierA, sku: "A4", name: "A4 Paper", category: "paper", unit_cost_cents: 450, reorder_point: 20, reorder_qty: 50, active: true },
    { org_id: "org_b", product_id: UUID.productB, supplier_id: UUID.supplierB, sku: "A4", name: "A4 Paper", category: "paper", unit_cost_cents: 500, reorder_point: 25, reorder_qty: 60, active: true },
  ];
  stock: Row[] = [
    { org_id: "org_a", product_id: UUID.productA, location: "main", on_hand: 12, reserved: 0 },
    { org_id: "org_b", product_id: UUID.productB, location: "main", on_hand: 60, reserved: 0 },
  ];
  movements: Row[] = [];
  pos: Row[] = [];
  items: Row[] = [];

  async query(sql: string, params: any[] = []): Promise<{ rows: Row[] }> {
    if (sql.includes("set_config")) { this.currentOrg = String(params[0]); return { rows: [] }; }
    if (/^(BEGIN|COMMIT|ROLLBACK)/.test(sql.trim())) return { rows: [] };
    const org = this.currentOrg;

    if (sql.includes("SELECT 1 FROM suppliers WHERE supplier_id") || sql.includes("FROM suppliers WHERE supplier_id")) {
      return { rows: this.suppliers.filter((r) => r.org_id === org && r.supplier_id === params[0]) };
    }
    if (sql.includes("SELECT 1 FROM suppliers WHERE supplier_code")) return { rows: this.suppliers.filter((r) => r.org_id === org && r.supplier_code === params[0]) };
    if (sql.includes("FROM suppliers WHERE active = TRUE")) return { rows: this.suppliers.filter((r) => r.org_id === org && r.active) };
    if (sql.includes("INSERT INTO suppliers")) {
      const row = { org_id: org, supplier_id: crypto.randomUUID(), supplier_code: params[1], name: params[2], contact_email: params[3], phone: params[4], terms_note: params[5], lead_time_days: params[6], active: true };
      this.suppliers.push(row); return { rows: [row] };
    }
    if (sql.includes("UPDATE suppliers SET")) {
      const row = this.suppliers.find((r) => r.org_id === org && r.supplier_id === params[0]);
      if (!row) return { rows: [] };
      Object.assign(row, { name: params[2] ?? row.name }); return { rows: [row] };
    }

    if (sql.includes("SELECT 1 FROM products WHERE sku")) return { rows: this.products.filter((r) => r.org_id === org && r.sku === params[0]) };
    if (sql.includes("FROM products WHERE product_id") && sql.includes("active = TRUE")) return { rows: this.products.filter((r) => r.org_id === org && r.product_id === params[0] && r.active) };
    if (sql.includes("FROM products WHERE product_id")) return { rows: this.products.filter((r) => r.org_id === org && r.product_id === params[0]) };
    if (sql.includes("SELECT unit_cost_cents FROM products")) return { rows: this.products.filter((r) => r.org_id === org && r.product_id === params[0]) };
    if (sql.includes("FROM products WHERE active = TRUE")) {
      let rows = this.products.filter((r) => r.org_id === org && r.active);
      if (params.length >= 3 && params[2] !== undefined) rows = rows.filter((r) => r.sku === params[2] || r.category === params[2]);
      return { rows: rows.slice(Number(params[params.length - 2] ?? 0), Number(params[params.length - 2] ?? 0) + Number(params[params.length - 1] ?? 50)) };
    }
    if (sql.includes("INSERT INTO products")) {
      const row = { org_id: org, product_id: crypto.randomUUID(), supplier_id: params[1], sku: params[2], name: params[3], category: params[4], unit_cost_cents: params[5], reorder_point: params[6], reorder_qty: params[7], active: true };
      this.products.push(row); return { rows: [row] };
    }
    if (sql.includes("UPDATE products SET")) {
      const row = this.products.find((r) => r.org_id === org && r.product_id === params[0]);
      if (!row) return { rows: [] };
      if (params.includes(false)) row.active = false;
      const nameMatch = sql.match(/name = \$(\d+)/);
      if (nameMatch) row.name = String(params[Number(nameMatch[1]) - 1]);
      return { rows: [row] };
    }

    if (sql.includes("COALESCE(SUM(on_hand),0)::int AS on_hand FROM inventory_stock")) {
      return { rows: [{ on_hand: this.stock.filter((r) => r.org_id === org && r.product_id === params[0]).reduce((s, r) => s + Number(r.on_hand), 0) }] };
    }
    if (sql.includes("SELECT on_hand FROM inventory_stock") && sql.includes("FOR UPDATE")) {
      const row = this.stock.find((r) => r.org_id === org && r.product_id === params[0] && r.location === "main");
      return { rows: row ? [{ on_hand: row.on_hand }] : [] };
    }
    if (sql.includes("UPDATE inventory_stock SET on_hand = on_hand +")) {
      const row = this.stock.find((r) => r.org_id === org && r.product_id === params[0] && r.location === "main");
      if (row) row.on_hand = Number(row.on_hand) + Number(params[1]);
      return { rows: [] };
    }
    if (sql.includes("INSERT INTO inventory_stock")) {
      const existing = this.stock.find((r) => r.org_id === org && r.product_id === params[1] && r.location === "main");
      // new code inserts 0 on conflict do nothing; old code inserted delta
      if (!existing) {
        const delta = params.length >= 3 ? Number(params[2]) : 0;
        this.stock.push({ org_id: org, product_id: params[1], location: "main", on_hand: Math.max(delta, 0), reserved: 0 });
      } else if (params.length >= 3) {
        const delta = Number(params[2]);
        existing.on_hand = Math.max(existing.on_hand + delta, 0);
      }
      return { rows: [] };
    }
    if (sql.includes("INSERT INTO stock_movements")) {
      const row = { org_id: org, movement_id: crypto.randomUUID(), product_id: params[1], movement_type: params[2], quantity: params[3], reference_id: params[4], note: params[5] };
      this.movements.push(row); return { rows: [row] };
    }
    if (sql.includes("FROM inventory_stock s JOIN products p")) {
      return { rows: this.stock.filter((r) => r.org_id === org).map((r) => ({ ...r, sku: this.products.find((p) => p.product_id === r.product_id)?.sku })) };
    }
    if (sql.includes("HAVING COALESCE(SUM(on_hand),0) <= p.reorder_point")) {
      return { rows: this.products.filter((r) => r.org_id === org && r.active).map((p) => ({
        product_id: p.product_id, sku: p.sku, name: p.name, reorder_point: p.reorder_point,
        on_hand: this.stock.filter((s) => s.org_id === org && s.product_id === p.product_id).reduce((n, s) => n + s.on_hand, 0),
      })).filter((p) => p.on_hand <= p.reorder_point) };
    }
    if (sql.includes("FROM stock_movements m")) return { rows: this.movements.filter((r) => r.org_id === org) };

    if (sql.includes("SELECT 1 FROM purchase_orders WHERE po_number")) return { rows: this.pos.filter((r) => r.org_id === org && r.po_number === params[0]) };
    if (sql.includes("FROM purchase_orders po")) {
      let rows = this.pos.filter((r) => r.org_id === org);
      if (params.length >= 2 && params[1] !== undefined) rows = rows.filter((r) => r.status === params[0]);
      return { rows: rows.map((r) => ({ ...r, supplier_name: this.suppliers.find((s) => s.supplier_id === r.supplier_id)?.name })) };
    }
    if (sql.includes("FROM purchase_orders WHERE po_id")) return { rows: this.pos.filter((r) => r.org_id === org && r.po_id === params[0]) };
    if (sql.includes("INSERT INTO purchase_orders")) {
      const row = { org_id: org, po_id: crypto.randomUUID(), supplier_id: params[1], po_number: params[2], expected_at: params[3], notes: params[4], status: "draft", created_by_user_id: params[5] };
      this.pos.push(row); return { rows: [row] };
    }
    if (sql.includes("UPDATE purchase_orders SET")) {
      const row = this.pos.find((r) => r.org_id === org && r.po_id === params[0]);
      if (!row) return { rows: [] };
      if (params.includes("cancelled")) row.status = "cancelled";
      if (params.includes("approved")) row.status = "approved";
      if (params.includes("received")) row.status = "received";
      if (params.includes("ordered")) row.status = "ordered";
      if (params.includes("submitted")) row.status = "submitted";
      return { rows: [row] };
    }
    if (sql.includes("FROM purchase_order_items i")) return { rows: this.items.filter((r) => r.org_id === org && r.po_id === params[0]) };
    if (sql.includes("INSERT INTO purchase_order_items")) {
      const existing = this.items.find((r) => r.org_id === org && r.po_id === params[1] && r.product_id === params[2]);
      if (existing) { existing.quantity += Number(params[3]); return { rows: [] }; }
      const row = { org_id: org, po_item_id: crypto.randomUUID(), po_id: params[1], product_id: params[2], quantity: params[3], unit_cost_cents: params[4] };
      this.items.push(row); return { rows: [row] };
    }
    return { rows: [] };
  }
}

const ctxStaff = { orgId: "org_a", userId: "user_a", role: "member", tier: "shared" as const };
const ctxManager = { orgId: "org_a", userId: "user_a", role: "manager", tier: "shared" as const };
const ctxOther = { orgId: "org_b", userId: "user_b", role: "member", tier: "shared" as const };
function env(db: FakeDb): any { return { __testDb: db, BILLING_REQUEST_STATE_SECRET: "phase2-secret" }; }

describe("Step 21 Phase 2 domain helpers", () => {
  it("computes order totals server-side, never from client input", () => {
    expect(computeOrderTotalCents([{ quantity: 2, unitCostCents: 450 }, { quantity: 3, unitCostCents: 100 }])).toBe(1200);
  });
  it("maps movement deltas and rejects zero quantity", () => {
    expect(movementDelta("received", -5)).toBe(5);
    expect(movementDelta("sold", -3)).toBe(-3);
    expect(() => movementSchema.parse({ productId: UUID.productA, movementType: "sold", quantity: 0 })).toThrow();
  });
  it("enforces valid PO state transitions", () => {
    expect(canTransition("draft", "submitted")).toBe(true);
    expect(canTransition("draft", "received")).toBe(false);
    expect(canTransition("received", "cancelled")).toBe(false);
  });
  it("validates product and PO input strictly", () => {
    expect(() => productCreateSchema.parse({ sku: "", name: "x", supplierId: "bad", unitCostCents: -1 })).toThrow();
    expect(() => purchaseOrderCreateSchema.parse({ supplierId: UUID.supplierA, poNumber: "PO-1", items: [] })).toThrow();
  });
});

describe("Step 21 Phase 2 domain services (mocked DB)", () => {
  it("product CRUD is tenant scoped", async () => {
    const db = new FakeDb();
    const created: any = await createProduct(env(db), ctxManager, { sku: "NEW-1", name: "New Product", supplierId: UUID.supplierA, unitCostCents: 100 });
    expect(created.sku).toBe("NEW-1");
    expect(await getProduct(env(db), ctxManager, created.product_id)).toMatchObject({ sku: "NEW-1" });
    await updateProduct(env(db), ctxManager, created.product_id, { name: "Renamed" } as any);
    expect(await getProduct(env(db), ctxManager, created.product_id)).toMatchObject({ name: "Renamed" });
    const other = await getProduct(env(db), ctxOther, created.product_id).catch((e) => e);
    expect(other).toBeInstanceOf(InventoryError);
  });
  it("staff cannot create products; manager can", async () => {
    const db = new FakeDb();
    await expect(createProduct(env(db), ctxStaff, { sku: "X", name: "X", supplierId: UUID.supplierA, unitCostCents: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(createSupplier(env(db), ctxManager, { supplierCode: "S2", name: "S2" })).resolves.toMatchObject({ supplier_code: "S2" });
  });
  it("stock-in updates stock and records a movement; negative stock refused", async () => {
    const db = new FakeDb();
    await recordStockMovement(env(db), ctxStaff, { productId: UUID.productA, movementType: "received", quantity: 10 });
    expect(db.stock[0].on_hand).toBe(22);
    expect(db.movements).toHaveLength(1);
    await expect(recordStockMovement(env(db), ctxStaff, { productId: UUID.productA, movementType: "sold", quantity: 100 })).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK" });
    expect(db.stock[0].on_hand).toBe(22);
    expect(await listStockMovements(env(db), ctxStaff, {})).toHaveLength(1);
  });
  it("one company's stock never changes another company's", async () => {
    const db = new FakeDb();
    await recordStockMovement(env(db), ctxStaff, { productId: UUID.productA, movementType: "received", quantity: 5 });
    expect(db.stock.find((s) => s.org_id === "org_b")!.on_hand).toBe(60);
    expect(await getLowStockProducts(env(db), ctxStaff, {})).toEqual([]);
    expect((await getLowStockProducts(env(db), ctxOther, {})).length).toBe(0);
  });
  it("PO creation computes totals and validates items; transitions enforced", async () => {
    const db = new FakeDb();
    const po: any = await createPurchaseOrder(env(db), ctxManager, {
      supplierId: UUID.supplierA, poNumber: "PO-2", items: [{ productId: UUID.productA, quantity: 3 }, { productId: UUID.productA, quantity: 2, unitCostCents: 600 }],
    });
    expect(po.total_cents).toBe(2550); // pre-merge: 3*450 + 2*600
    const full = await getPurchaseOrder(env(db), ctxManager, po.po_id);
    expect(full.items).toHaveLength(1);
    expect(full.total_cents).toBe(2250); // merged line: 5 units at first unit cost
    await expect(updatePurchaseOrder(env(db), ctxManager, { poId: po.po_id, status: "received" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    await expect(updatePurchaseOrder(env(db), ctxManager, { poId: po.po_id, status: "submitted" })).resolves.toMatchObject({ status: "submitted" });
  });
  it("duplicate PO numbers are rejected", async () => {
    const db = new FakeDb();
    const input = { supplierId: UUID.supplierA, poNumber: "PO-DUP", items: [{ productId: UUID.productA, quantity: 1 }] };
    await createPurchaseOrder(env(db), ctxManager, input);
    await expect(createPurchaseOrder(env(db), ctxManager, input)).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("Step 21 Phase 2 MCP tools (mocked DB)", () => {
  function tools(db: FakeDb) {
    const registered: Record<string, { cfg: any; handler: Function }> = {};
    const fakeServer: any = { registerTool: (name: string, cfg: any, handler: Function) => { registered[name] = { cfg, handler }; } };
    registerInventoryTools(fakeServer, ctxManager, env(db));
    return registered;
  }
  it("registers all 16 core tools with annotations", () => {
    const t = tools(new FakeDb());
    const expected = ["list_products","get_product","create_product","update_product","list_stock_levels","get_low_stock_products","record_stock_movement","list_stock_movements","list_suppliers","get_supplier","create_supplier","update_supplier","list_purchase_orders","get_purchase_order","create_purchase_order","update_purchase_order"];
    for (const name of expected) {
      expect(t[name]).toBeTruthy();
      expect(t[name].cfg.annotations).toBeTruthy();
      expect(typeof t[name].cfg.description).toBe("string");
    }
  });
  it("returns structured success output and safe error output", async () => {
    const t = tools(new FakeDb());
    const okRes: any = await t.list_products.handler({ limit: 5 });
    expect(okRes.isError).toBeUndefined();
    expect(okRes.structuredContent.result).toBeDefined();
    expect(okRes.content[0].text).toContain("untrusted data");
    const errRes: any = await t.get_product.handler({ productId: "00000000-0000-0000-0000-000000000000" });
    expect(errRes.isError).toBe(true);
    expect(errRes.structuredContent.result.code).toBe("NOT_FOUND");
  });
  it("cancellation requires sealed confirmation token and rejects tamper/replay", async () => {
    const db = new FakeDb();
    const po: any = await createPurchaseOrder(env(db), ctxManager, { supplierId: UUID.supplierA, poNumber: "PO-C", items: [{ productId: UUID.productA, quantity: 1 }] });
    const t = tools(db);
    const first: any = await t.update_purchase_order.handler({ poId: po.po_id, status: "cancelled" });
    expect(first.structuredContent.result.kind).toBe("input_required");
    const token = first.structuredContent.result.confirmationToken;
    const rejected: any = await t.update_purchase_order.handler({ poId: po.po_id, status: "cancelled", confirmationToken: "bad.token" });
    expect(rejected.isError).toBe(true);
    const accepted: any = await t.update_purchase_order.handler({ poId: po.po_id, status: "cancelled", confirmationToken: token });
    expect(accepted.isError).toBeUndefined();
    const replay: any = await t.update_purchase_order.handler({ poId: po.po_id, status: "cancelled", confirmationToken: token });
    expect(replay.isError).toBe(true);
  });
});
