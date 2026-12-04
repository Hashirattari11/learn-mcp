-- Step 21 Phase 1: base tenant/settings tables for Stockroom Inventory (Neon).
-- Tenant boundary is org_id (Better Auth organization id), set per transaction via app.tenant_id.

CREATE TABLE IF NOT EXISTS company_settings (
  org_id TEXT PRIMARY KEY,
  company_name TEXT NOT NULL,
  reorder_review_day TEXT NOT NULL DEFAULT 'Monday',
  default_currency TEXT NOT NULL DEFAULT 'USD',
  approval_threshold_cents INTEGER NOT NULL DEFAULT 50000 CHECK (approval_threshold_cents >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE company_settings FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_company_settings ON company_settings;
CREATE POLICY tenant_isolation_company_settings ON company_settings
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
