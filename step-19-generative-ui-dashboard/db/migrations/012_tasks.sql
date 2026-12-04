-- 012 (Step 14): MCP Tasks extension state mapped to Cloudflare Workflow instances.
-- Tasks are tenant-scoped; task handles never reveal cross-tenant existence.

CREATE TABLE IF NOT EXISTS mcp_tasks (
  org_id                 text        NOT NULL,
  task_id                text        NOT NULL,
  workflow_instance_id   text        NOT NULL,
  workflow_name          text        NOT NULL DEFAULT 'generate_sales_report',
  tool_name              text        NOT NULL DEFAULT 'generate_sales_report',
  requested_by_user_id   text        NOT NULL,
  request_id             text        NOT NULL,
  status                 text        NOT NULL CHECK (status IN ('working', 'input_required', 'completed', 'failed', 'cancelled')),
  current_step           text        NOT NULL DEFAULT 'queued',
  progress_message       text,
  progress_current       integer,
  progress_total         integer,
  input_request_id       text,
  input_request         jsonb,
  input_response         jsonb,
  result                 jsonb,
  error                  jsonb,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  completed_at           timestamptz,
  ttl_ms                 integer,
  poll_interval_ms       integer,
  PRIMARY KEY (org_id, task_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS mcp_tasks_org_workflow_idx ON mcp_tasks (org_id, workflow_instance_id);
CREATE INDEX IF NOT EXISTS mcp_tasks_org_user_idx ON mcp_tasks (org_id, requested_by_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS mcp_tasks_org_status_idx ON mcp_tasks (org_id, status);

ALTER TABLE mcp_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE mcp_tasks FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON mcp_tasks;
CREATE POLICY tenant_isolation ON mcp_tasks TO stockroom_connector, stockroom_owner
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

GRANT SELECT, INSERT, UPDATE ON public.mcp_tasks TO stockroom_connector;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mcp_tasks TO stockroom_owner;
