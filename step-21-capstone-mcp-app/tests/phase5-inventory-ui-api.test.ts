import { describe, expect, it } from "vitest";
import { handleAppApi } from "../src/app-api";
import {
  createProduct, listProducts, updateProduct, deactivateProduct, getProduct,
  createSupplier, listSuppliers,
  recordStockMovement, listStockLevels, getLowStockProducts, listStockMovements,
  createPurchaseOrder, getPurchaseOrder, updatePurchaseOrder,
} from "../src/inventory-service";

type Row = Record<string, any>;
const IDS = {
  supplierA: "11111111-1111-4111-8111-111111111111",
  supplierB: "22222222-2222-4222-8222-222222222222",
  productA: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  productB: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
};

class FakeDb {
  currentOrg = "";
  suppliers: Row[] = [
    { org_id: "org_a", supplier_id: IDS.supplierA, supplier_code: "SUP-A", name: "Supplier A", active: true, lead_time_days: 7 },
    { org_id: "org_b", supplier_id: IDS.supplierB, supplier_code: "SUP-B", name: "Supplier B", active: true, lead_time_days: 7 },
  ];
  products: Row[] = [
    { org_id: "org_a", product_id: IDS.productA, supplier_id: IDS.supplierA, sku: "SKU-A", name: "Widget A", category: "general", unit_cost_cents: 500, reorder_point: 5, reorder_qty: 10, active: true },
    { org_id: "org_b", product_id: IDS.productB, supplier_id: IDS.supplierB, sku: "SKU-B", name: "Widget B", category: "general", unit_cost_cents: 700, reorder_point: 3, reorder_qty: 5, active: true },
  ];
  stock: Row[] = [
    { org_id: "org_a", product_id: IDS.productA, location: "main", on_hand: 2, reserved: 0 },
    { org_id: "org_b", product_id: IDS.productB, location: "main", on_hand: 20, reserved: 0 },
  ];
  movements: Row[] = [];
  pos: Row[] = [];
  items: Row[] = [];

  async query(sql: string, params: any[] = []): Promise<{ rows: Row[] }> {
    if (sql.includes("set_config")) { this.currentOrg = String(params[0]); return { rows: [] }; }
    if (/^(BEGIN|COMMIT|ROLLBACK)/.test(sql.trim())) return { rows: [] };
    const org = this.currentOrg;

    if (sql.includes("FROM suppliers WHERE supplier_id")) return { rows: this.suppliers.filter(r => r.org_id===org && r.supplier_id===params[0]) };
    if (sql.includes("SELECT 1 FROM suppliers WHERE supplier_code")) return { rows: this.suppliers.filter(r => r.org_id===org && r.supplier_code===params[0]) };
    if (sql.startsWith("SELECT * FROM suppliers WHERE active = TRUE") || (sql.includes("FROM suppliers WHERE active = TRUE") && !sql.includes("supplier_id"))) return { rows: this.suppliers.filter(r => r.org_id===org && r.active) };
    if (sql.includes("INSERT INTO suppliers")) { const row={ org_id:org,supplier_id:crypto.randomUUID(),supplier_code:params[1],name:params[2],contact_email:params[3],phone:params[4],terms_note:params[5],lead_time_days:params[6],active:true }; this.suppliers.push(row); return {rows:[row]}; }
    if (sql.includes("UPDATE suppliers SET")) { const row=this.suppliers.find(r=>r.org_id===org && r.supplier_id===params[0]); if(!row) return {rows:[]}; Object.assign(row,{supplier_code:params[1]??row.supplier_code,name:params[2]??row.name,updated_at:params[params.length-1]}); return {rows:[row]}; }

    if (sql.includes("SELECT 1 FROM products WHERE sku")) return { rows: this.products.filter(r => r.org_id===org && r.sku===params[0]) };
    if (sql.includes("FROM products WHERE product_id") && sql.includes("active = TRUE")) return { rows: this.products.filter(r => r.org_id===org && r.product_id===params[0] && r.active) };
    if (sql.includes("SELECT * FROM products WHERE product_id")) return { rows: this.products.filter(r => r.org_id===org && r.product_id===params[0]) };
    if (sql.includes("SELECT unit_cost_cents FROM products")) return { rows: this.products.filter(r => r.org_id===org && r.product_id===params[0]).map(r=>({unit_cost_cents:r.unit_cost_cents})) };
    if (sql.includes("FROM products") && sql.includes("ORDER BY name")) {
      let rows = this.products.filter(r => r.org_id===org);
      // active filter param is boolean in our updated query
      if (params.some(p => p === true)) rows = rows.filter(r => r.active === true);
      if (params.some(p => p === false)) rows = rows.filter(r => r.active === false);
      const search = params.find(p => typeof p === 'string' && p.startsWith('%'));
      if (search) { const s=String(search).slice(1,-1).toLowerCase(); rows = rows.filter(r => r.name.toLowerCase().includes(s) || r.sku.toLowerCase().includes(s)); }
      return { rows };
    }
    if (sql.includes("INSERT INTO products")) { const row={ org_id:org, product_id:crypto.randomUUID(), supplier_id:params[1], sku:params[2], name:params[3], category:params[4], unit_cost_cents:params[5], reorder_point:params[6], reorder_qty:params[7], active:true }; this.products.push(row); return {rows:[row]}; }
    if (sql.includes("UPDATE products SET")) {
      const row=this.products.find(r=>r.org_id===org && r.product_id===params[0]); if(!row) return {rows:[]};
      if (sql.includes("active =") && params.includes(false)) row.active = false;
      // name update
      const nameIdx = sql.indexOf("name = $");
      if (nameIdx >= 0) { const m = sql.match(/name = \$(\d+)/); if (m) row.name = params[Number(m[1])-1]; }
      row.updated_at = params[params.length-1];
      return { rows:[row] };
    }

    if (sql.includes("COALESCE(SUM(on_hand),0)::int AS on_hand FROM inventory_stock")) {
      return { rows:[{ on_hand: this.stock.filter(r=>r.org_id===org && r.product_id===params[0]).reduce((s,r)=>s+Number(r.on_hand),0)}] };
    }
    if (sql.includes("SELECT on_hand FROM inventory_stock") && sql.includes("FOR UPDATE")) {
      const row = this.stock.find(r=>r.org_id===org && r.product_id===params[0] && r.location==='main');
      return { rows: row ? [{ on_hand: row.on_hand }] : [] };
    }
    if (sql.includes("UPDATE inventory_stock SET on_hand = on_hand +")) {
      const row = this.stock.find(r=>r.org_id===org && r.product_id===params[0] && r.location==='main');
      if (row) row.on_hand = Number(row.on_hand) + Number(params[1]);
      return { rows:[] };
    }
    if (sql.includes("INSERT INTO inventory_stock")) {
      const existing = this.stock.find(r=>r.org_id===org && r.product_id===params[1] && r.location==='main');
      if (!existing) {
        const delta = params.length >= 3 ? Number(params[2]) : 0;
        this.stock.push({ org_id:org, product_id:params[1], location:'main', on_hand:Math.max(delta,0), reserved:0 });
      } else if (params.length >= 3) {
        const delta = Number(params[2]);
        existing.on_hand = Math.max(existing.on_hand + delta, 0);
      }
      return { rows:[] };
    }
    if (sql.includes("INSERT INTO stock_movements")) {
      const row={ org_id:org,movement_id:crypto.randomUUID(),product_id:params[1],movement_type:params[2],quantity:params[3],reference_id:params[4],note:params[5],occurred_at:new Date().toISOString() };
      this.movements.push(row); return { rows:[row] };
    }
    if (sql.includes("FROM inventory_stock s JOIN products p")) {
      return { rows: this.stock.filter(r=>r.org_id===org).map(r=>({ ...r, sku:this.products.find(p=>p.product_id===r.product_id)?.sku, name:this.products.find(p=>p.product_id===r.product_id)?.name, reorder_point:this.products.find(p=>p.product_id===r.product_id)?.reorder_point })) };
    }
    if (sql.includes("suggested_order_qty") || sql.includes("HAVING COALESCE(SUM(on_hand),0) <= p.reorder_point")) {
      return { rows: this.products.filter(r=>r.org_id===org && r.active).map(p=>({ product_id:p.product_id, sku:p.sku, name:p.name, reorder_point:p.reorder_point, reorder_qty:p.reorder_qty, supplier_id:p.supplier_id, on_hand:this.stock.filter(s=>s.org_id===org && s.product_id===p.product_id).reduce((n,s)=>n+Number(s.on_hand),0), suggested_order_qty: Math.max(p.reorder_point - this.stock.filter(s=>s.org_id===org && s.product_id===p.product_id).reduce((n,s)=>n+Number(s.on_hand),0),0) })).filter(p=>p.on_hand <= p.reorder_point) };
    }
    if (sql.includes("FROM stock_movements m")) return { rows: this.movements.filter(r=>r.org_id===org).map(m=>({ ...m, sku:this.products.find(p=>p.product_id===m.product_id)?.sku, name:this.products.find(p=>p.product_id===m.product_id)?.name })) };

    if (sql.includes("SELECT 1 FROM purchase_orders WHERE po_number")) return { rows: this.pos.filter(r=>r.org_id===org && r.po_number===params[0]) };
    if (sql.includes("SELECT po.*, s.name AS supplier_name FROM purchase_orders po") && sql.includes("WHERE po.po_id = $1")) {
      const row = this.pos.find(r=>r.org_id===org && r.po_id===params[0]);
      if (!row) return { rows:[] };
      return { rows:[{...row, supplier_name:this.suppliers.find(s=>s.supplier_id===row.supplier_id)?.name}] };
    }
    if (sql.includes("FROM purchase_orders po")) {
      const rows = this.pos.filter(r=>r.org_id===org).map(r=>({ ...r, supplier_name:this.suppliers.find(s=>s.supplier_id===r.supplier_id)?.name }));
      return { rows };
    }
    if (sql.includes("SELECT * FROM purchase_orders WHERE po_id")) return { rows: this.pos.filter(r=>r.org_id===org && r.po_id===params[0]) };
    if (sql.includes("INSERT INTO purchase_orders")) { const row={ org_id:org,po_id:crypto.randomUUID(),supplier_id:params[1],po_number:params[2],expected_at:params[3],notes:params[4],created_by_user_id:params[5],status:'draft' }; this.pos.push(row); return {rows:[row]}; }
    if (sql.includes("UPDATE purchase_orders SET")) { const row=this.pos.find(r=>r.org_id===org && r.po_id===params[0]); if(!row) return {rows:[]}; if (sql.includes('status = $')) { const m=sql.match(/status = \$(\d+)/); if(m) row.status=params[Number(m[1])-1]; } return {rows:[row]}; }

    if (sql.includes("FROM purchase_order_items i") || sql.includes("FROM purchase_order_items")) {
      return { rows: this.items.filter(r=>r.org_id===org && r.po_id===params[0]).map(i=>({ ...i, sku:this.products.find(p=>p.product_id===i.product_id)?.sku, name:this.products.find(p=>p.product_id===i.product_id)?.name, line_total_cents:Number(i.quantity)*Number(i.unit_cost_cents) })) };
    }
    if (sql.includes("INSERT INTO purchase_order_items")) { const row={ org_id:org, po_item_id:crypto.randomUUID(), po_id:params[1], product_id:params[2], quantity:params[3], unit_cost_cents:params[4] }; this.items.push(row); return {rows:[row]}; }

    return { rows: [] };
  }
}
function makeEnv(db: FakeDb) { return { HYPERDRIVE: { connectionString: "postgres://fake" }, __testDb: db } as any; }
const adminA = { orgId: "org_a", userId: "user_a", role: "owner", tier: "shared" as const };
const staffA = { orgId: "org_a", userId: "user_staff", role: "staff", tier: "shared" as const };
const adminB = { orgId: "org_b", userId: "user_b", role: "owner", tier: "shared" as const };

describe("Phase 5 inventory service flows (mocked DB)", () => {
  it("lists/creates/updates/archives products within tenant", async () => {
    const db = new FakeDb(); const env = makeEnv(db);
    const before = await listProducts(env, adminA);
    expect(before.length).toBe(1);
    const created = await createProduct(env, adminA, { sku: "SKU-NEW", name: "New Widget", supplierId: IDS.supplierA, unitCostCents: 100, reorderPoint: 2, reorderQty: 5 }) as any;
    expect(created.sku).toBe("SKU-NEW");
    const updated = await updateProduct(env, adminA, String(created.product_id), { name: "Updated Widget" } as any) as any;
    expect(updated.name).toBe("Updated Widget");
    const archived = await deactivateProduct(env, adminA, String(created.product_id)) as any;
    expect(archived.active).toBe(false);
  });

  it("rejects staff product mutation and cross-tenant product access", async () => {
    const db = new FakeDb(); const env = makeEnv(db);
    await expect(createProduct(env, staffA, { sku: "X", name: "X", supplierId: IDS.supplierA, unitCostCents: 1 })).rejects.toThrow(/permission/i);
    await expect(getProduct(env, adminA, IDS.productB)).rejects.toThrow(/not found/i);
  });

  it("records stock movement and rejects insufficient outgoing stock", async () => {
    const db = new FakeDb(); const env = makeEnv(db);
    const ok = await recordStockMovement(env, adminA, { productId: IDS.productA, movementType: "received", quantity: 5, note: "test" });
    expect(ok.movement.movement_type).toBe("received");
    await expect(recordStockMovement(env, adminA, { productId: IDS.productA, movementType: "sold", quantity: 9999 })).rejects.toThrow(/Insufficient stock/i);
  });

  it("returns low-stock products and movement history", async () => {
    const db = new FakeDb(); const env = makeEnv(db);
    await recordStockMovement(env, adminA, { productId: IDS.productA, movementType: "sold", quantity: 1 });
    const low = await getLowStockProducts(env, adminA);
    expect(low.some((p: any) => p.product_id === IDS.productA)).toBe(true);
    const moves = await listStockMovements(env, adminA, { productId: IDS.productA });
    expect(moves.length).toBeGreaterThan(0);
  });

  it("creates purchase order with server-calculated total and enforces status transitions", async () => {
    const db = new FakeDb(); const env = makeEnv(db);
    const po = await createPurchaseOrder(env, adminA, { supplierId: IDS.supplierA, poNumber: "PO-100", items: [{ productId: IDS.productA, quantity: 3, unitCostCents: 500 }] }) as any;
    expect(po.total_cents).toBe(1500);
    const fetched = await getPurchaseOrder(env, adminA, String(po.po_id)) as any;
    expect(fetched.total_cents).toBe(1500);
    await expect(updatePurchaseOrder(env, adminA, { poId: String(po.po_id), status: "received" } as any)).rejects.toThrow(/Cannot change purchase order status/i);
    const submitted = await updatePurchaseOrder(env, adminA, { poId: String(po.po_id), status: "submitted" } as any) as any;
    expect(submitted.status).toBe("submitted");
  });

  it("reorder flow creates a draft PO (service-level) and rejects invalid selection", async () => {
    const db = new FakeDb(); const env = makeEnv(db);
    await expect(createPurchaseOrder(env, adminA, { supplierId: IDS.supplierA, poNumber: "PO-BAD", items: [] as any })).rejects.toThrow();
    const po = await createPurchaseOrder(env, adminA, { supplierId: IDS.supplierA, poNumber: "PO-REORDER", items: [{ productId: IDS.productA, quantity: 10 }] }) as any;
    expect(po.po_number).toBe("PO-REORDER");
  });
});

describe("Phase 5 app API auth guards", () => {
  it("returns 401 for unauthenticated API requests", async () => {
    const req = new Request("https://example.com/api/app/products");
    const auth = { api: { getSession: async () => null } } as any;
    const env = { DB: { prepare: () => ({ bind: () => ({ first: async () => null }) }) } } as any;
    const res = await handleAppApi(req, env, auth);
    expect(res?.status).toBe(401);
  });

  it("returns 403 when session has no org membership", async () => {
    const req = new Request("https://example.com/api/app/products");
    const auth = { api: { getSession: async () => ({ user: { id: "u1", email: "a@b.com" } }) } } as any;
    const env = { __testAuthDb: { prepare: () => ({ bind: () => ({ first: async () => null }) }), batch: async () => [] } } as any;
    const res = await handleAppApi(req, env, auth);
    expect(res?.status).toBe(403);
  });
});
