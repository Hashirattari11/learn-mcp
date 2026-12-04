-- 005: Row-level security on every business table.
-- ENABLE + FORCE means even the table owner is subject to the policies.
-- The connector role can only see or write rows for the company set for the
-- current transaction. With no company set, current_setting(..., true) is
-- null, so the comparison is never true and the query fails closed.
--
-- Run this migration LAST. Later migrations must set app.tenant_id or use
-- row_security = off explicitly while changing protected tables.

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON customers;
CREATE POLICY tenant_isolation ON customers TO stockroom_connector, stockroom_owner
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON categories;
CREATE POLICY tenant_isolation ON categories TO stockroom_connector, stockroom_owner
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE products FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON products;
CREATE POLICY tenant_isolation ON products TO stockroom_connector, stockroom_owner
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON orders;
CREATE POLICY tenant_isolation ON orders TO stockroom_connector, stockroom_owner
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON order_items;
CREATE POLICY tenant_isolation ON order_items TO stockroom_connector, stockroom_owner
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- Staging tables are read by compare_designs and must be protected too.
ALTER TABLE staging.flat_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE staging.flat_sales FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON staging.flat_sales;
CREATE POLICY tenant_isolation ON staging.flat_sales TO stockroom_connector, stockroom_owner
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE staging.flat_sales_1nf ENABLE ROW LEVEL SECURITY;
ALTER TABLE staging.flat_sales_1nf FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON staging.flat_sales_1nf;
CREATE POLICY tenant_isolation ON staging.flat_sales_1nf TO stockroom_connector, stockroom_owner
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE staging.sales_2nf_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE staging.sales_2nf_orders FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON staging.sales_2nf_orders;
CREATE POLICY tenant_isolation ON staging.sales_2nf_orders TO stockroom_connector, stockroom_owner
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE staging.sales_2nf_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE staging.sales_2nf_lines FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON staging.sales_2nf_lines;
CREATE POLICY tenant_isolation ON staging.sales_2nf_lines TO stockroom_connector, stockroom_owner
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- No SECURITY DEFINER functions and no views or materialized views are
-- created for the connector, so there is no path around RLS through them.
