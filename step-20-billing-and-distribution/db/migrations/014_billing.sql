-- Step 20 billing: company plans, Stripe mapping, event dedupe, audit.
-- Additive only. Tenant-owned tables use RLS with the existing app.tenant_id pattern.

CREATE TABLE IF NOT EXISTS company_billing (
  org_id TEXT PRIMARY KEY,
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free','pro','team')),
  subscription_status TEXT NOT NULL DEFAULT 'inactive',
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  stripe_price_id TEXT,
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  monthly_call_limit INTEGER NOT NULL DEFAULT 200,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS billing_checkout_sessions (
  session_id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  plan TEXT NOT NULL CHECK (plan IN ('pro','team')),
  status TEXT NOT NULL DEFAULT 'created',
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_billing_checkout_sessions_org ON billing_checkout_sessions(org_id);

CREATE TABLE IF NOT EXISTS stripe_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  org_id TEXT,
  stripe_object_id TEXT,
  stripe_created INTEGER,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'processed',
  note TEXT
);
CREATE INDEX IF NOT EXISTS idx_stripe_events_org ON stripe_events(org_id);

CREATE TABLE IF NOT EXISTS billing_audit (
  id BIGSERIAL PRIMARY KEY,
  org_id TEXT NOT NULL,
  actor_user_id TEXT,
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_billing_audit_org ON billing_audit(org_id, created_at DESC);

-- RLS (tenant-owned tables)
ALTER TABLE company_billing ENABLE ROW LEVEL SECURITY;
ALTER TABLE company_billing FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_company_billing ON company_billing;
CREATE POLICY tenant_isolation_company_billing ON company_billing
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE billing_checkout_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_checkout_sessions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_billing_checkout_sessions ON billing_checkout_sessions;
CREATE POLICY tenant_isolation_billing_checkout_sessions ON billing_checkout_sessions
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE billing_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_audit FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_billing_audit ON billing_audit;
CREATE POLICY tenant_isolation_billing_audit ON billing_audit
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- stripe_events is a global dedupe/idempotency table (webhook has no signed-in user).
-- Not tenant-owned; keep server-only and never expose via MCP tools.
-- (Tenant-owned tables above have ENABLE+FORCE RLS.)
