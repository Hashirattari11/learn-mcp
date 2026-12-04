-- 007: per-company settings. Stored in the business database with row-level
-- security (one row per company, keyed by org_id) and cached in Workers KV under
-- org:<orgId>:settings.

CREATE TABLE IF NOT EXISTS company_settings (
  org_id text PRIMARY KEY,
  currency text,
  fiscal_year_start text,
  sales_threshold numeric,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE company_settings FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON company_settings;
CREATE POLICY tenant_isolation ON company_settings
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
