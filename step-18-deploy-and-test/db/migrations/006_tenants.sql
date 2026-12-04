-- 006: tenant routing. One row per company: isolation tier and target database.
-- Tier is resolved per request from the verified token's company and decides
-- whether the tenant router sends the query to the shared database (RLS on) or
-- to the enterprise company's own dedicated database.

CREATE TABLE IF NOT EXISTS tenants (
  org_id text PRIMARY KEY,
  tier text NOT NULL DEFAULT 'shared',
  database_name text NOT NULL DEFAULT 'shared',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON tenants;
CREATE POLICY tenant_isolation ON tenants
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
