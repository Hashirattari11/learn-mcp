-- 011 (Step 13): durable Cloudflare Workflow sales reports.
-- One row per Workflow instance. Tenant-safe RLS mirrors Step 12 imports.
-- Workflow runs are scoped to org_id and requested_by_user_id; status is
-- written only after runtime membership re-checks. Publishing re-checks both
-- starter membership and approver admin inside the consequential step.

CREATE TABLE IF NOT EXISTS reports (
  org_id                 text        NOT NULL,
  report_id              text        NOT NULL,
  run_id                 text        NOT NULL,
  requested_by_user_id   text        NOT NULL,
  request_id             text        NOT NULL,
  idempotency_key        text,
  workflow_name          text        NOT NULL DEFAULT 'generate_sales_report',
  year                   integer     NOT NULL CHECK (year BETWEEN 1900 AND 9999),
  status                 text        NOT NULL CHECK (status IN ('queued', 'running', 'awaiting_approval', 'published', 'refused', 'failed')),
  current_step           text        NOT NULL DEFAULT 'queued',
  published              boolean     NOT NULL DEFAULT false,
  published_at           timestamptz,
  refusal_reason         text,
  error                  text,
  totals                 jsonb,
  summary                jsonb,
  report                 jsonb,
  approved_by_user_id    text,
  approved_at            timestamptz,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, report_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS reports_org_run_idx ON reports (org_id, run_id);
CREATE INDEX IF NOT EXISTS reports_org_created_idx ON reports (org_id, created_at DESC);
CREATE INDEX IF NOT EXISTS reports_org_status_idx ON reports (org_id, status);
CREATE INDEX IF NOT EXISTS reports_org_requester_idx ON reports (org_id, requested_by_user_id);

ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE reports FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON reports;
CREATE POLICY tenant_isolation ON reports TO stockroom_connector, stockroom_owner
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

GRANT SELECT, INSERT, UPDATE ON public.reports TO stockroom_connector;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reports TO stockroom_owner;
