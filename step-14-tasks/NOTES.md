# Step 14 — Long-Running Work with MCP Tasks

**Live `/mcp` URL:** `https://learn-mcp-step-14.hashirattari73.workers.dev/mcp`  
**Worker:** `https://learn-mcp-step-14.hashirattari73.workers.dev` (current deployed version `d8b8270e-f1b7-4fff-a7d8-c934986b61a2`; includes ownership-hardening fix for tasks get/cancel)

## Status
- Step 14 implemented in `step-14-tasks/` from Step 13 baseline.
- Isolated Step 14 Cloudflare + Neon resources created and configured. No Step 14 infra recreated during remediation.
- D1 auth schema applied; Neon migrations `001-012` applied.
- **Steps 3–12 code untouched. Step 13 code untouched.** Step 13 was redeployed once earlier (no code change) to restore `generate_sales_report` workflow ownership after Step 14 initial deploy reassigned the account-unique workflow name. Step 14 now uses permanent workflow name `generate_sales_report_step14`. No Step 13/14 redeploy during this remediation.

## Permanent Workflow name / collision
- **Permanent Step 14 workflow name:** `generate_sales_report_step14` (class `SalesReportWorkflow`, binding `SALES_REPORT_WORKFLOW`).
- **Why collision occurred:** Cloudflare Workflow names are account-unique. Step 14 initially deployed with `generate_sales_report`, same name as Step 13, so Cloudflare reassigned ownership to Step 14.
- **Why Step 13 redeployment was needed:** to restore Step 13’s workflow ownership without changing Step 13 code; Step 13 redeployed immediately after collision was detected.
- **Future prevention:** every step that defines a Workflow must use a step-unique workflow name (e.g., `generate_sales_report_stepNN` or `<domain>_stepNN`) even if class/binding names stay similar. Check `wrangler.jsonc` workflow names against deployed account workflows before deploy; use `wrangler deploy --dry-run` warning as a hard stop.

## Architecture / Task lifecycle
- Same Worker serves `/mcp`, Better Auth, D1 auth, Neon business DB via Hyperdrive/RLS, Durable Objects, Queues, and Cloudflare Workflows.
- `generate_sales_report` is exposed through MCP Tasks extension `io.modelcontextprotocol/tasks`. `initialize` advertises `capabilities.extensions["io.modelcontextprotocol/tasks"]`.
- **Task handle mapping:** `task_id = workflow_instance_id = runId`, persisted in tenant-scoped `mcp_tasks`. Any stateless Worker instance can resolve by `org_id + task_id` and sync from Workflow instance status.
- **Lifecycle:** `working` (running), `input_required` (waiting for elicitation/confirmation), `completed` (published/result), `failed` (workflow/step error), `cancelled` (user cancel, denial, removed-user/unauthorized confirmation, or terminated workflow).
- **Progress:** workflow step updates sync to `mcp_tasks`; `tasks/get` syncs terminal Workflow status where needed.
- **Cancellation:** `tasks/cancel` terminates actual Workflow instance (`instance.terminate()`) and marks task cancelled.
- **input_required/elicitation:** if report covers >1 calendar year of orders, workflow stores elicitation input request in `mcp_tasks`, sets `input_required`, waits on `step.waitForEvent("report-confirmation")`. `tasks/update` verifies org+membership+initiating user, rechecks membership before resuming, sends confirmation event. Denial/unauthorized/removed-user causes cancellation/refusal with clear reason.

## Security review findings
- **Reviewed:** `src/tasks.ts`, `src/workflows.ts`, `db/migrations/012_tasks.sql`, `src/index.ts`, `src/workflow-tools.ts`, tenant/auth wiring.
- **Org/user association:** `mcp_tasks` has `org_id`, `requested_by_user_id`, `request_id`; task creation uses authenticated tenant context only.
- **Ownership checks:** `tasks/get`, `tasks/update`, `tasks/cancel` require authenticated tenant + current membership and tenant-scoped DB lookup. During remediation, `tasks/get` and `tasks/cancel` were hardened to require initiating-user ownership (`requested_by_user_id === ctx.userId`), matching `tasks/update`. Unauthorized/cross-tenant/missing returns `Not found`.
- **Elicitation membership recheck:** `tasks/update` rechecks membership/role before sending confirmation event; removed/non-member user cannot resume (returns Not found or cancels task depending on branch). Workflow also rechecks same user/still member before resuming consequential work.
- **No client org override:** org/user come from resolved tenant/auth context, never request params.
- **RLS:** `mcp_tasks` has `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, tenant isolation policy using `current_setting('app.tenant_id', true)` for `stockroom_connector, stockroom_owner`. Connector has least privilege, NOBYPASSRLS.
- **No sensitive leak:** task handlers return generic `Not found` for missing/cross-tenant/unauthorized; no task payload leakage.
- **Residual note:** task list/discovery is not exposed as a broad tool; handlers operate on explicit taskId. Any future task listing must be tenant-scoped and ownership-filtered.

## Fallback tools
- Preserved: `start_sales_report`, `get_report_status`, `approve_report`. `generate_sales_report` added as task-capable entry.

## Automated test results
### Commands run (Task 1)
- `npm run build:widgets` — **PASS** (orders-table, sales-chart, order-form, task-status built).
- `npm run typecheck` — **PASS** (`wrangler types && tsc --noEmit && tsc --noEmit -p widgets/tsconfig.json`).
- `npm test` (full suite, after tool-list fix + ownership hardening + tasks tests) — **15 passed / 2 skipped files; 102 passed / 2 failed / 9 skipped tests (113 total), 164.72s**. Failures: `tests/draft-tools.test.ts` “builds and reads a draft over several tool calls” and “clears a draft” timed out at 30s. These are pre-existing flaky DO timing failures unrelated to Step 14 Tasks changes.
- Isolated rerun: `npx vitest run tests/draft-tools.test.ts` — **1 file passed, 7/7 tests passed (30.44s)**.
- `npx wrangler deploy --dry-run` — **PASS**.

### Dedicated MCP Tasks tests (Task 2)
- Added `tests/tasks.test.ts` (mocked DB/workflow; not production E2E). **17/17 PASS**.
- Covers: task creation; task ID→Workflow instance mapping; `tasks/get` status; progress updates; successful completion; workflow failure; task cancellation; actual Workflow termination; `input_required` state; `tasks/update` confirmation; workflow resumption after confirmation; denial confirmation payload; user membership removal while waiting refused; unauthorized user resume refused; cross-tenant task access denied; cross-tenant cancellation denied; fallback sales report tools registered.

## Production verification
- **Smoke (verified 2026-12-02):** `GET /` 200, `GET /api/auth/ok` 200, unauth `POST /mcp` 401, `OPTIONS /mcp` 204.
- **Deployed bindings/resources:** Worker `learn-mcp-step-14`, D1 `learn-mcp-step-14-auth` `a3dd372f-2051-46c2-83f6-999ba3ff47d5`, KV `a1e192fe439f49548341c9e857e701d8`, Queue `step14-order-imports` + DLQ, Hyperdrive `522222daf8ff44fdbf8b65e187e8515c`, Workflow `generate_sales_report_step14`, DO `USER_STATE`.
- **Authenticated MCP E2E:** **BLOCKED** — no interactive OAuth-capable MCP client/browser session available in this environment. Not fabricated.

### Manual authenticated verification instructions (precise)
1. Open MCP client supporting Streamable HTTP + OAuth (Claude/ChatGPT/MCP Inspector with OAuth). Connect to `https://learn-mcp-step-14.hashirattari73.workers.dev/mcp`.
2. Complete OAuth PKCE; confirm authenticated `tools/list` includes `generate_sales_report`, `start_sales_report`, `get_report_status`, `approve_report`.
3. Call `generate_sales_report` (small year with single-year data) — expect task handle with `taskId==runId`, status working.
4. Poll `tasks/get` until completed/failed; confirm progress/status changes and final result.
5. Create a report spanning >1 year to trigger `input_required`; confirm task has elicitation input request. Call `tasks/update` with `approved:true` and confirm resume; repeat with `approved:false` and confirm cancellation/refusal.
6. Start a task and call `tasks/cancel`; verify task cancelled and Workflow instance terminated (no further progression).
7. Cross-tenant: from Org B, call `tasks/get/cancel/update` on Org A taskId — expect Not found/no sensitive info.
8. Removed-user: remove initiating user while task input_required; attempt `tasks/update` — expect refusal/cancellation, no resume.

## Known limitations / blockers
- Authenticated MCP E2E over real OAuth PKCE client not run here (blocked). 
- MCP Tasks client support matrix showed limited/partial/no confirmed checks at time of implementation; README note mentions Claude rollout. Verify before claiming client support. Fallback tools remain.
- Full suite has 2 flaky pre-existing draft-tools 30s timeouts; isolated rerun passes. Not caused by Step 14 changes.
- Task ownership hardened to initiating user for get/cancel/update; if product wants org-admin visibility, add explicit admin policy with audit.

## Files changed in this remediation (Step 14 only)
- `src/tasks.ts` — ownership hardening for `tasks/get` and `tasks/cancel`.
- `tests/tasks.test.ts` — new dedicated MCP Tasks tests (17 cases, mocked).
- `NOTES.md` — updated with actual evidence, security/collision/verification details.