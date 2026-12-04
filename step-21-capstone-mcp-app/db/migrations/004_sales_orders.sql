-- Step 21 Sales module (additive): customers + sales orders.
-- Tenant-owned, RLS enforced. No fake data.

CREATE TABLE IF NOT EXISTS customers (
  org_id TEXT NOT NULL,
  customer_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, customer_id)
);

CREATE TABLE IF NOT EXISTS sales_orders (
  org_id TEXT NOT NULL,
  so_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  so_number TEXT NOT NULL,
  customer_id UUID,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','confirmed','fulfilled','cancelled')),
  notes TEXT,
  created_by_user_id TEXT NOT NULL,
  confirmed_at TIMESTAMPTZ,
  fulfilled_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, so_id),
  UNIQUE (org_id, so_number),
  CONSTRAINT fk_so_customer FOREIGN KEY (customer_id) REFERENCES customers(customer_id),
  CONSTRAINT fk_so_customer_org FOREIGN KEY (org_id, customer_id) REFERENCES customers(org_id, customer_id)
);

CREATE TABLE IF NOT EXISTS sales_order_items (
  org_id TEXT NOT NULL,
  so_item_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  so_id UUID NOT NULL,
  product_id UUID NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  line_total_cents INTEGER GENERATED ALWAYS AS (quantity * unit_price_cents) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, so_item_id),
  UNIQUE (org_id, so_id, product_id),
  CONSTRAINT fk_soi_so FOREIGN KEY (so_id) REFERENCES sales_orders(so_id),
  CONSTRAINT fk_soi_so_org FOREIGN KEY (org_id, so_id) REFERENCES sales_orders(org_id, so_id),
  CONSTRAINT fk_soi_product FOREIGN KEY (product_id) REFERENCES products(product_id),
  CONSTRAINT fk_soi_product_org FOREIGN KEY (org_id, product_id) REFERENCES products(org_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_customers_org ON customers(org_id);
CREATE INDEX IF NOT EXISTS idx_sales_orders_org_status ON sales_orders(org_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_order_items_org_so ON sales_order_items(org_id, so_id);

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_customers ON customers;
CREATE POLICY tenant_isolation_customers ON customers
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE sales_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_orders FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_sales_orders ON sales_orders;
CREATE POLICY tenant_isolation_sales_orders ON sales_orders
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE sales_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_order_items FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_sales_order_items ON sales_order_items;
CREATE POLICY tenant_isolation_sales_order_items ON sales_order_items
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
