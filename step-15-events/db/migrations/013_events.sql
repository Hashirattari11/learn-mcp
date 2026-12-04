-- 013 (Step 15): MCP Events extension state.
-- Events are tenant-scoped; event_subscriptions are per company per event type.

CREATE TABLE IF NOT EXISTS events (
  org_id       text        NOT NULL,
  event_type   text        NOT NULL,
  event_id     text        NOT NULL,
  payload      jsonb       NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  user_id      text        NOT NULL,
  PRIMARY KEY (org_id, event_id)
);

CREATE INDEX IF NOT EXISTS events_org_created_idx ON events (org_id, created_at DESC);

CREATE TABLE IF NOT EXISTS event_subscriptions (
  org_id               text        NOT NULL,
  event_type          text        NOT NULL,
  subscriber_user_id text        NOT NULL,
  subscribed_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, event_type, subscriber_user_id)
);

ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON events;
CREATE POLICY tenant_isolation ON events TO stockroom_connector, stockroom_owner
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE event_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_subscriptions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON event_subscriptions;
CREATE POLICY tenant_isolation ON event_subscriptions TO stockroom_connector, stockroom_owner
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.events TO stockroom_connector;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.events TO stockroom_owner;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_subscriptions TO stockroom_connector;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_subscriptions TO stockroom_owner;
