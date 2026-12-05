-- Step 21: one-off Stripe Payments for sales orders.
-- Payment state is written only from verified Stripe webhook events.

ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'unpaid';
ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS stripe_checkout_session_id TEXT;
ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS stripe_payment_intent_id TEXT;
ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_orders_payment_status_check') THEN
    ALTER TABLE sales_orders ADD CONSTRAINT sales_orders_payment_status_check
      CHECK (payment_status IN ('unpaid', 'pending', 'paid', 'failed', 'refunded'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_sales_orders_checkout_session
  ON sales_orders (stripe_checkout_session_id) WHERE stripe_checkout_session_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS payment_checkout_sessions (
  session_id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  so_id UUID NOT NULL,
  created_by_user_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'usd',
  status TEXT NOT NULL DEFAULT 'created',
  stripe_payment_intent_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payment_checkout_org ON payment_checkout_sessions (org_id);

ALTER TABLE payment_checkout_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_checkout_sessions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_payment_checkout ON payment_checkout_sessions;
CREATE POLICY tenant_isolation_payment_checkout ON payment_checkout_sessions
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- Narrow lookup for the verified webhook path: session -> owning org/order/amount.
CREATE OR REPLACE FUNCTION payment_checkout_lookup(p_session_id TEXT)
RETURNS TABLE (org_id TEXT, so_id UUID, status TEXT, amount_cents INTEGER, currency TEXT)
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT org_id, so_id, status, amount_cents, currency
  FROM payment_checkout_sessions WHERE session_id = p_session_id LIMIT 1
$$;

GRANT EXECUTE ON FUNCTION payment_checkout_lookup(TEXT) TO stockroom_app_test;
GRANT SELECT, INSERT, UPDATE, DELETE ON payment_checkout_sessions TO stockroom_app_test;
