-- Step 21 Phase 1: Stockroom Inventory domain schema (3NF) + RLS.
-- All tenant-owned tables include org_id and are isolated by app.tenant_id.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS suppliers (
  org_id TEXT NOT NULL,
  supplier_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_code TEXT NOT NULL,
  name TEXT NOT NULL,
  contact_email TEXT,
  phone TEXT,
  terms_note TEXT,
  lead_time_days INTEGER NOT NULL DEFAULT 7 CHECK (lead_time_days >= 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, supplier_id),
  UNIQUE (org_id, supplier_code)
);

CREATE TABLE IF NOT EXISTS products (
  org_id TEXT NOT NULL,
  product_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID NOT NULL,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  unit_cost_cents INTEGER NOT NULL CHECK (unit_cost_cents >= 0),
  reorder_point INTEGER NOT NULL DEFAULT 0 CHECK (reorder_point >= 0),
  reorder_qty INTEGER NOT NULL DEFAULT 1 CHECK (reorder_qty > 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, product_id),
  UNIQUE (org_id, sku),
  CONSTRAINT fk_products_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers(supplier_id),
  CONSTRAINT fk_products_supplier_org FOREIGN KEY (org_id, supplier_id) REFERENCES suppliers(org_id, supplier_id)
);

CREATE TABLE IF NOT EXISTS inventory_stock (
  org_id TEXT NOT NULL,
  stock_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL,
  location TEXT NOT NULL DEFAULT 'main',
  on_hand INTEGER NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
  reserved INTEGER NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, product_id, location),
  CONSTRAINT fk_stock_product FOREIGN KEY (product_id) REFERENCES products(product_id),
  CONSTRAINT fk_stock_product_org FOREIGN KEY (org_id, product_id) REFERENCES products(org_id, product_id)
);

CREATE TABLE IF NOT EXISTS stock_movements (
  org_id TEXT NOT NULL,
  movement_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('received','sold','adjusted','reserved','released')),
  quantity INTEGER NOT NULL CHECK (quantity <> 0),
  reference_type TEXT,
  reference_id TEXT,
  note TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_movement_product FOREIGN KEY (product_id) REFERENCES products(product_id),
  CONSTRAINT fk_movement_product_org FOREIGN KEY (org_id, product_id) REFERENCES products(org_id, product_id)
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  org_id TEXT NOT NULL,
  po_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID NOT NULL,
  po_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','ordered','received','cancelled')),
  ordered_at TIMESTAMPTZ,
  expected_at TIMESTAMPTZ,
  received_at TIMESTAMPTZ,
  notes TEXT,
  created_by_user_id TEXT NOT NULL,
  approved_by_user_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, po_id),
  UNIQUE (org_id, po_number),
  CONSTRAINT fk_po_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers(supplier_id),
  CONSTRAINT fk_po_supplier_org FOREIGN KEY (org_id, supplier_id) REFERENCES suppliers(org_id, supplier_id)
);

CREATE TABLE IF NOT EXISTS purchase_order_items (
  org_id TEXT NOT NULL,
  po_item_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id UUID NOT NULL,
  product_id UUID NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_cost_cents INTEGER NOT NULL CHECK (unit_cost_cents >= 0),
  line_total_cents INTEGER GENERATED ALWAYS AS (quantity * unit_cost_cents) STORED,
  received_quantity INTEGER NOT NULL DEFAULT 0 CHECK (received_quantity >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, po_item_id),
  UNIQUE (org_id, po_id, product_id),
  CONSTRAINT fk_poi_po FOREIGN KEY (po_id) REFERENCES purchase_orders(po_id),
  CONSTRAINT fk_poi_po_org FOREIGN KEY (org_id, po_id) REFERENCES purchase_orders(org_id, po_id),
  CONSTRAINT fk_poi_product FOREIGN KEY (product_id) REFERENCES products(product_id),
  CONSTRAINT fk_poi_product_org FOREIGN KEY (org_id, product_id) REFERENCES products(org_id, product_id)
);

-- Useful indexes
CREATE INDEX IF NOT EXISTS idx_suppliers_org ON suppliers(org_id);
CREATE INDEX IF NOT EXISTS idx_products_org ON products(org_id);
CREATE INDEX IF NOT EXISTS idx_products_org_supplier ON products(org_id, supplier_id);
CREATE INDEX IF NOT EXISTS idx_stock_org_product ON inventory_stock(org_id, product_id);
CREATE INDEX IF NOT EXISTS idx_movements_org_product_time ON stock_movements(org_id, product_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_po_org_status ON purchase_orders(org_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_poi_org_po ON purchase_order_items(org_id, po_id);

-- RLS
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_suppliers ON suppliers;
CREATE POLICY tenant_isolation_suppliers ON suppliers
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE products FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_products ON products;
CREATE POLICY tenant_isolation_products ON products
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE inventory_stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_stock FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_inventory_stock ON inventory_stock;
CREATE POLICY tenant_isolation_inventory_stock ON inventory_stock
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_stock_movements ON stock_movements;
CREATE POLICY tenant_isolation_stock_movements ON stock_movements
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_orders FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_purchase_orders ON purchase_orders;
CREATE POLICY tenant_isolation_purchase_orders ON purchase_orders
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE purchase_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_order_items FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_purchase_order_items ON purchase_order_items;
CREATE POLICY tenant_isolation_purchase_order_items ON purchase_order_items
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
