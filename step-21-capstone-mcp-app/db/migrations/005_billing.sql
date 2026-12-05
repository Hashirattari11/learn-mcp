-- Step 21: Stripe subscription billing (monthly only).
-- Tenant-owned billing state with RLS. Cross-tenant Stripe webhook lookups go
-- through narrow SECURITY DEFINER functions that return only the org mapping.

CREATE TABLE IF NOT EXISTS company_billing (
  org_id TEXT PRIMARY KEY,
  plan TEXT NOT NULL DEFAULT 'free',
  subscription_status TEXT NOT NULL DEFAULT 'inactive',
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  stripe_price_id TEXT,
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  monthly_call_limit INTEGER NOT NULL DEFAULT 200,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_company_billing_stripe_customer
  ON company_billing (stripe_customer_id) WHERE stripe_customer_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_company_billing_stripe_subscription
  ON company_billing (stripe_subscription_id) WHERE stripe_subscription_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS billing_checkout_sessions (
  session_id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  plan TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'created',
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_billing_checkout_org ON billing_checkout_sessions (org_id);
CREATE INDEX IF NOT EXISTS idx_billing_checkout_customer ON billing_checkout_sessions (stripe_customer_id);
CREATE INDEX IF NOT EXISTS idx_billing_checkout_subscription ON billing_checkout_sessions (stripe_subscription_id);

CREATE TABLE IF NOT EXISTS stripe_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  org_id TEXT,
  stripe_object_id TEXT,
  stripe_created BIGINT,
  status TEXT NOT NULL DEFAULT 'processed',
  note TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_stripe_events_org ON stripe_events (org_id, stripe_created DESC);

CREATE TABLE IF NOT EXISTS billing_audit (
  audit_id BIGSERIAL PRIMARY KEY,
  org_id TEXT NOT NULL,
  actor_user_id TEXT,
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_billing_audit_org ON billing_audit (org_id, created_at DESC);

-- RLS: every direct read/write is tenant-scoped.
ALTER TABLE company_billing ENABLE ROW LEVEL SECURITY;
ALTER TABLE company_billing FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_company_billing ON company_billing;
CREATE POLICY tenant_isolation_company_billing ON company_billing
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE billing_checkout_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_checkout_sessions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_billing_checkout ON billing_checkout_sessions;
CREATE POLICY tenant_isolation_billing_checkout ON billing_checkout_sessions
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE stripe_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE stripe_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_stripe_events ON stripe_events;
CREATE POLICY tenant_isolation_stripe_events ON stripe_events
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE billing_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_audit FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_billing_audit ON billing_audit;
CREATE POLICY tenant_isolation_billing_audit ON billing_audit
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- Narrow SECURITY DEFINER helpers for the verified Stripe webhook path.
-- They expose only the org mapping needed to scope the subsequent RLS work.

CREATE OR REPLACE FUNCTION billing_checkout_lookup(p_session_id TEXT)
RETURNS TABLE (org_id TEXT, plan TEXT, status TEXT, stripe_customer_id TEXT, stripe_subscription_id TEXT)
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT org_id, plan, status, stripe_customer_id, stripe_subscription_id
  FROM billing_checkout_sessions WHERE session_id = p_session_id LIMIT 1
$$;

CREATE OR REPLACE FUNCTION billing_org_for_customer(p_customer_id TEXT)
RETURNS TEXT
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT org_id FROM company_billing WHERE stripe_customer_id = p_customer_id LIMIT 1
$$;

CREATE OR REPLACE FUNCTION billing_org_for_subscription(p_subscription_id TEXT)
RETURNS TEXT
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT COALESCE(
    (SELECT org_id FROM company_billing WHERE stripe_subscription_id = p_subscription_id LIMIT 1),
    (SELECT org_id FROM billing_checkout_sessions WHERE stripe_subscription_id = p_subscription_id LIMIT 1)
  )
$$;

CREATE OR REPLACE FUNCTION stripe_event_claim(
  p_event_id TEXT, p_event_type TEXT, p_org_id TEXT, p_object_id TEXT, p_created BIGINT
) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO stripe_events (event_id, event_type, org_id, stripe_object_id, stripe_created)
  VALUES (p_event_id, p_event_type, p_org_id, p_object_id, p_created)
  ON CONFLICT (event_id) DO NOTHING;
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION stripe_event_mark(p_event_id TEXT, p_status TEXT, p_note TEXT)
RETURNS VOID
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  UPDATE stripe_events SET status = p_status, note = p_note WHERE event_id = p_event_id
$$;

CREATE OR REPLACE FUNCTION stripe_event_max_created(p_org_id TEXT, p_exclude_event_id TEXT)
RETURNS BIGINT
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT MAX(stripe_created) FROM stripe_events
  WHERE org_id = p_org_id AND status = 'processed' AND event_id <> p_exclude_event_id
    AND (event_type LIKE 'customer.subscription.%' OR event_type = 'checkout.session.completed')
$$;

GRANT EXECUTE ON FUNCTION billing_checkout_lookup(TEXT) TO stockroom_app_test;
GRANT EXECUTE ON FUNCTION billing_org_for_customer(TEXT) TO stockroom_app_test;
GRANT EXECUTE ON FUNCTION billing_org_for_subscription(TEXT) TO stockroom_app_test;
GRANT EXECUTE ON FUNCTION stripe_event_claim(TEXT, TEXT, TEXT, TEXT, BIGINT) TO stockroom_app_test;
GRANT EXECUTE ON FUNCTION stripe_event_mark(TEXT, TEXT, TEXT) TO stockroom_app_test;
GRANT EXECUTE ON FUNCTION stripe_event_max_created(TEXT, TEXT) TO stockroom_app_test;

GRANT SELECT, INSERT, UPDATE, DELETE ON company_billing TO stockroom_app_test;
GRANT SELECT, INSERT, UPDATE, DELETE ON billing_checkout_sessions TO stockroom_app_test;
GRANT SELECT, INSERT, UPDATE, DELETE ON stripe_events TO stockroom_app_test;
GRANT SELECT, INSERT, UPDATE, DELETE ON billing_audit TO stockroom_app_test;
GRANT USAGE, SELECT ON SEQUENCE billing_audit_audit_id_seq TO stockroom_app_test;
