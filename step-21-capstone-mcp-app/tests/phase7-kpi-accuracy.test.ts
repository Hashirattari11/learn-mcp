import { describe, expect, it } from "vitest";
import { getInventoryDashboardSummary } from "../src/inventory-service";

type Row = Record<string, any>;
class FakeDb {
  currentOrg = "";
  async query(sql: string, params: any[] = []): Promise<{ rows: Row[] }> {
    if (sql.includes("set_config")) { this.currentOrg = String(params[0]); return { rows: [] }; }
    if (/^(BEGIN|COMMIT|ROLLBACK)/.test(sql.trim())) return { rows: [] };
    const org = this.currentOrg;
    // Simulate dataset larger than old list cap (250 products, 120 low stock, 80 suppliers, 300 open POs)
    if (sql.includes("COUNT(*)::int AS count FROM products WHERE active = TRUE")) return { rows: [{ count: org === "org_a" ? 250 : 7 }] };
    if (sql.includes("COUNT(*)::int AS count FROM suppliers WHERE active = TRUE")) return { rows: [{ count: org === "org_a" ? 80 : 2 }] };
    if (sql.includes("COUNT(*)::int AS count FROM (\n        SELECT p.product_id")) return { rows: [{ count: org === "org_a" ? 120 : 1 }] };
    if (sql.includes("COUNT(*)::int AS count FROM purchase_orders")) return { rows: [{ count: org === "org_a" ? 300 : 0 }] };
    if (sql.includes("FROM stock_movements m LEFT JOIN products p")) return { rows: org === "org_a" ? [{ movement_id: "m1", product_id: "p1", movement_type: "received", quantity: 5, name: "Widget" }] : [] };
    if (sql.includes("suggested_order_qty")) return { rows: org === "org_a" ? [{ product_id: "p1", sku: "S1", name: "Widget", reorder_point: 10, reorder_qty: 10, supplier_id: "s1", on_hand: 2, suggested_order_qty: 8 }] : [] };
    return { rows: [] };
  }
}
function makeEnv(db: FakeDb) { return { HYPERDRIVE: { connectionString: "postgres://fake" }, __testDb: db } as any; }
const adminA = { orgId: "org_a", userId: "u1", role: "owner", tier: "shared" as const };
const adminB = { orgId: "org_b", userId: "u2", role: "owner", tier: "shared" as const };

describe("Phase 7 KPI accuracy", () => {
  it("uses aggregate counts (not capped list lengths) and is tenant-scoped", async () => {
    const env = makeEnv(new FakeDb());
    const a = await getInventoryDashboardSummary(env, adminA, { movementLimit: 5 });
    expect(a.productsCount).toBe(250);
    expect(a.lowStockCount).toBe(120);
    expect(a.suppliersCount).toBe(80);
    expect(a.openPurchaseOrdersCount).toBe(300);
    expect(a.lowStock.length).toBe(1);

    const b = await getInventoryDashboardSummary(env, adminB, { movementLimit: 5 });
    expect(b.productsCount).toBe(7);
    expect(b.lowStockCount).toBe(1);
    expect(b.suppliersCount).toBe(2);
    expect(b.openPurchaseOrdersCount).toBe(0);
  });
});
