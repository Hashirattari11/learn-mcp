-- Step 21: customer order workflow upgrades.
-- Manual (non-inventory) order items, contact/shipping fields, totals,
-- expanded status state machine and an append-only status history.

-- Order items may be manual, so product_id becomes optional.
ALTER TABLE sales_order_items ALTER COLUMN product_id DROP NOT NULL;
ALTER TABLE sales_order_items ADD COLUMN IF NOT EXISTS item_name TEXT;
ALTER TABLE sales_order_items ADD COLUMN IF NOT EXISTS sku TEXT;
ALTER TABLE sales_order_items ADD COLUMN IF NOT EXISTS is_catalog_item BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS contact_email TEXT;
ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS contact_phone TEXT;
ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS ship_to TEXT;
ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS discount_cents INTEGER NOT NULL DEFAULT 0 CHECK (discount_cents >= 0);
ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS tax_cents INTEGER NOT NULL DEFAULT 0 CHECK (tax_cents >= 0);
ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS shipped_at TIMESTAMPTZ;
ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;

-- One stock-out movement per product per sales order (idempotent shipping).
CREATE UNIQUE INDEX IF NOT EXISTS uq_movements_sales_order
  ON stock_movements (org_id, reference_id, product_id)
  WHERE reference_type = 'sales_order' AND product_id IS NOT NULL;

-- Expanded state machine. 'fulfilled' is kept as a legacy terminal state.
ALTER TABLE sales_orders DROP CONSTRAINT IF EXISTS sales_orders_status_check;
ALTER TABLE sales_orders ADD CONSTRAINT sales_orders_status_check
  CHECK (status IN ('draft','confirmed','processing','ready_to_ship','shipped','delivered','cancelled','fulfilled'));

CREATE TABLE IF NOT EXISTS sales_order_status_history (
  history_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id TEXT NOT NULL,
  so_id UUID NOT NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  note TEXT,
  changed_by_user_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, history_id),
  CONSTRAINT fk_soh_so FOREIGN KEY (so_id) REFERENCES sales_orders(so_id),
  CONSTRAINT fk_soh_so_org FOREIGN KEY (org_id, so_id) REFERENCES sales_orders(org_id, so_id)
);
CREATE INDEX IF NOT EXISTS idx_so_history_org_so ON sales_order_status_history (org_id, so_id, created_at);

ALTER TABLE sales_order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_order_status_history FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_so_history ON sales_order_status_history;
CREATE POLICY tenant_isolation_so_history ON sales_order_status_history
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- Selling price for products (cost already exists).
ALTER TABLE products ADD COLUMN IF NOT EXISTS selling_price_cents INTEGER;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_selling_price_check') THEN
    ALTER TABLE products ADD CONSTRAINT products_selling_price_check CHECK (selling_price_cents IS NULL OR selling_price_cents >= 0);
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON sales_order_status_history TO stockroom_app_test;
