-- 010: Bulk import tracking for Cloudflare Queues (Step 12).
-- One import per request, many rows processed asynchronously by the queue consumer.
-- Idempotency key: (org_id, import_id, row_number) in import_rows.
-- RLS: every row is scoped to org_id = current_setting('app.tenant_id', true).

CREATE TABLE IF NOT EXISTS imports (
  org_id               text        NOT NULL,
  import_id            text        NOT NULL,
  requested_by_user_id text        NOT NULL,
  status               text        NOT NULL CHECK (status IN ('queued', 'processing', 'completed', 'completed_with_errors', 'refused', 'failed')),
  total_rows           integer     NOT NULL CHECK (total_rows >= 0),
  processed_rows       integer     NOT NULL DEFAULT 0 CHECK (processed_rows >= 0),
  succeeded_rows       integer     NOT NULL DEFAULT 0 CHECK (succeeded_rows >= 0),
  failed_rows          integer     NOT NULL DEFAULT 0 CHECK (failed_rows >= 0),
  refusal_reason       text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  finished_at          timestamptz,
  PRIMARY KEY (org_id, import_id)
);

CREATE TABLE IF NOT EXISTS import_rows (
  org_id        text        NOT NULL,
  import_id     text        NOT NULL,
  row_number    integer     NOT NULL CHECK (row_number > 0),
  status        text        NOT NULL CHECK (status IN ('succeeded', 'failed')),
  order_id      text,
  error_code    text,
  error_message text,
  processed_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, import_id, row_number),
  FOREIGN KEY (org_id, import_id) REFERENCES imports (org_id, import_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS imports_org_created_idx ON imports (org_id, created_at DESC);
CREATE INDEX IF NOT EXISTS import_rows_org_import_idx ON import_rows (org_id, import_id, row_number);

ALTER TABLE imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE imports FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON imports;
CREATE POLICY tenant_isolation ON imports TO stockroom_connector, stockroom_owner
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE import_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_rows FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON import_rows;
CREATE POLICY tenant_isolation ON import_rows TO stockroom_connector, stockroom_owner
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
