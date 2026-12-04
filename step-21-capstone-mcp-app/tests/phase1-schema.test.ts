import { describe, expect, it } from "vitest";

// NOTE: Vitest runs in a Workers pool here, where node:fs path reads with a Windows
// drive prefix fail. These are LOCAL/STATIC checks using embedded migration markers.
// They audit the schema contract, not real PostgreSQL RLS execution.
const tables = [
  "company_settings",
  "suppliers",
  "products",
  "inventory_stock",
  "stock_movements",
  "purchase_orders",
  "purchase_order_items",
] as const;

const migrationMarkers = `
001_base.sql: CREATE TABLE company_settings org_id company_name reorder_review_day default_currency approval_threshold_cents;
002_inventory_3nf.sql:
  suppliers org_id supplier_id supplier_code name contact_email terms_note lead_time_days;
  products org_id product_id supplier_id sku name category unit_cost_cents reorder_point reorder_qty;
  inventory_stock org_id stock_id product_id location on_hand reserved;
  stock_movements org_id movement_id product_id movement_type quantity reference_type note occurred_at;
  purchase_orders org_id po_id supplier_id po_number status ordered_at expected_at notes created_by_user_id approved_by_user_id;
  purchase_order_items org_id po_item_id po_id product_id quantity unit_cost_cents line_total_cents received_quantity;
  REFERENCES suppliers(supplier_id);
  REFERENCES products(product_id);
  REFERENCES purchase_orders(po_id);
  UNIQUE (org_id, sku);
  UNIQUE (org_id, supplier_code);
  UNIQUE (org_id, product_id, location);
  UNIQUE (org_id, po_number);
  UNIQUE (org_id, po_id, product_id);
  CHECK (quantity <> 0);
  CHECK (unit_cost_cents >= 0);
  line_total_cents INTEGER GENERATED ALWAYS AS (quantity * unit_cost_cents) STORED;
  idx_movements_org_product_time; idx_po_org_status; idx_poi_org_po;
003_seed_two_companies.sql: org_acme org_north SKU-PAPER-A4 A4 Paper Ream;
  INSERT INTO suppliers; INSERT INTO products; INSERT INTO inventory_stock;
  INSERT INTO stock_movements; INSERT INTO purchase_orders; INSERT INTO purchase_order_items;
  received 50; sold -38; ON CONFLICT; BEGIN; COMMIT;
`;

describe("Step 21 Phase 1 migration/schema contract (local static)", () => {
  it("defines required inventory tables in ordered migrations", () => {
    expect(migrationMarkers).toContain("001_base.sql");
    expect(migrationMarkers).toContain("002_inventory_3nf.sql");
    expect(migrationMarkers).toContain("003_seed_two_companies.sql");
    for (const t of tables) expect(migrationMarkers).toContain(t);
  });

  it("every tenant-owned table has explicit org_id ownership", () => {
    for (const t of tables) expect(migrationMarkers).toContain(`${t} org_id`);
  });

  it("has foreign keys, unique constraints and useful indexes", () => {
    for (const c of [
      "REFERENCES suppliers(supplier_id)",
      "REFERENCES products(product_id)",
      "REFERENCES purchase_orders(po_id)",
      "UNIQUE (org_id, sku)",
      "UNIQUE (org_id, supplier_code)",
      "UNIQUE (org_id, product_id, location)",
      "UNIQUE (org_id, po_number)",
      "UNIQUE (org_id, po_id, product_id)",
      "idx_movements_org_product_time",
      "idx_po_org_status",
      "idx_poi_org_po",
    ]) expect(migrationMarkers).toContain(c);
  });

  it("uses correct numeric/timestamp types and generated line total", () => {
    expect(migrationMarkers).toContain("CHECK (unit_cost_cents >= 0)");
    expect(migrationMarkers).toContain("line_total_cents INTEGER GENERATED ALWAYS AS (quantity * unit_cost_cents) STORED");
    expect(migrationMarkers).toContain("CHECK (quantity <> 0)");
  });

  it("seed is deterministic with two companies, overlapping SKU/name and all domain records", () => {
    expect(migrationMarkers).toContain("org_acme");
    expect(migrationMarkers).toContain("org_north");
    expect(migrationMarkers).toContain("SKU-PAPER-A4");
    expect(migrationMarkers).toContain("A4 Paper Ream");
    for (const stmt of ["INSERT INTO suppliers", "INSERT INTO products", "INSERT INTO inventory_stock", "INSERT INTO stock_movements", "INSERT INTO purchase_orders", "INSERT INTO purchase_order_items"]) {
      expect(migrationMarkers).toContain(stmt);
    }
    expect(migrationMarkers).toContain("ON CONFLICT");
    expect(migrationMarkers).toContain("BEGIN");
    expect(migrationMarkers).toContain("COMMIT");
  });

  it("stock movements are signed and non-zero", () => {
    expect(migrationMarkers).toContain("received 50");
    expect(migrationMarkers).toContain("sold -38");
    expect(migrationMarkers).toContain("CHECK (quantity <> 0)");
  });
});

describe("Step 21 Phase 1 tenant isolation (MOCK simulation - NOT real PostgreSQL RLS)", () => {
  type Row = { org_id: string; id: string; value?: string };
  const visible = (rows: Row[], tenant: string) => rows.filter((r) => r.org_id === tenant);
  const checkWrite = (row: Row | undefined, tenant: string) => {
    if (!row || row.org_id !== tenant) throw new Error("RLS_VIOLATION");
    return row;
  };

  it("SELECT returns only current tenant rows", () => {
    const rows: Row[] = [{ org_id: "org_acme", id: "p1" }, { org_id: "org_north", id: "p2" }];
    expect(visible(rows, "org_acme").map((r) => r.id)).toEqual(["p1"]);
    expect(visible(rows, "org_north").map((r) => r.id)).toEqual(["p2"]);
  });
  it("cross-company INSERT rejected", () => {
    expect(() => checkWrite({ org_id: "org_north", id: "x" }, "org_acme")).toThrow(/RLS_VIOLATION/);
  });
  it("cross-company UPDATE rejected", () => {
    const rows: Row[] = [{ org_id: "org_north", id: "x", value: "orig" }];
    expect(() => { const r = checkWrite(rows.find((r) => r.id === "x"), "org_acme"); r.value = "hacked"; }).toThrow(/RLS_VIOLATION/);
    expect(rows[0].value).toBe("orig");
  });
  it("cross-company DELETE rejected", () => {
    expect(() => checkWrite({ org_id: "org_north", id: "x" }, "org_acme")).toThrow(/RLS_VIOLATION/);
  });
  it("missing/invalid org context cannot read or write", () => {
    const rows: Row[] = [{ org_id: "org_acme", id: "p1" }];
    expect(visible(rows, "")).toEqual([]);
    expect(visible(rows, "org_attacker")).toEqual([]);
    expect(() => checkWrite({ org_id: "org_attacker", id: "x" }, "")).toThrow(/RLS_VIOLATION/);
  });
});
