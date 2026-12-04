# Step 13 — Durable Jobs with Cloudflare Workflows

**Live `/mcp` URL:** NOT DEPLOYED. Local implementation only. Expected after approved deployment: `https://learn-mcp-step-13.<your-subdomain>.workers.dev/mcp`

## Status

- Local Step 13 implementation and verification are complete.
- No remote Cloudflare/Neon resources created.
- No remote migrations applied.
- No secrets set/changed.
- No Worker deployed.
- No commit/push performed.
- Steps 3–12 not intentionally modified. Step 12 configuration/resources preserved.

## Investigation summary

### Official Step 13 requirements (from `step-13-cloudflare-workflows/README.md`)

- Durable execution with Cloudflare Workflows in the **same Worker** that serves `/mcp`.
- `generate_sales_report` Workflow class bound in `wrangler.jsonc`.
- Year-end sales report workflow:
  - reads one year of Neon sales data in pages,
  - computes totals by **month**, **product**, and **customer**,
  - saves finished report to a Neon `reports` table owned by the signed-in user/company,
  - durable named steps; finished steps are saved; failed steps retried; resumes after crash/redeploy,
  - `step.do`,
  - `step.sleep`,
  - `step.waitForEvent` for manager approval before publish,
  - per-step retries and idempotent steps,
  - every run carries Step 7 tenant envelope (`orgId`, `userId`, `requestId`),
  - every query uses tenant router/RLS (`forTenant`, `set_config('app.tenant_id', ..., true)`),
  - per-user/per-company scoping.
- MCP tools:
  - `start_sales_report` — start Workflow, return run ID immediately; correct annotations.
  - `get_report_status` — current step, error, finished short summary; user can only see own company's runs.
  - `approve_report` — send approval event; only company admin (`admin`/`owner`); right before publishing re-check in DB approver is still admin and run starter is still member; if either lost right, end run as `refused` with clear reason.
- Preserve Step 12 Queues and Step 11 Durable Objects and existing auth/tenant/Better Auth model.
- No separate auth system.
- No `orgId`/`userId` tool input; tenant comes from verified token.
- `compatibility_date: 2026-11-27`.
- `@cloudflare/vitest-plugin` testing preserved.
- Official Cloudflare Workflows APIs/conventions.

### Existing reusable architecture (Step 12 copied; Step 11 reviewed; Step 12 not modified)

- `src/index.ts`: Better Auth routes + `requireMcpAuth` + `resolveTenant` + `createMcpHandler`; re-exports `UserState`; adds `SalesReportWorkflow`.
- `src/handler.ts`: fresh MCP server per request, verified tenant context.
- `src/server.ts`: `createServer(ctx, env)`, register tools.
- `src/tenant.ts`: `TenantContext`, `tenantEnvelope`, `tenantKey`, `tenantObjectName`, `isAdmin`, `resolveTenant`.
- `src/auth.ts`: existing Better Auth + organization + MCP plugin; no changes to auth architecture.
- `src/db/pg-client.ts`: `getTenantClient`, `forTenant`, `Queryable`, `DbEnv`, `set_config('app.tenant_id', $1, true)`, Hyperdrive, Neon.
- `src/db/queries.ts`: order schema + inserts + RLS conventions.
- `src/draft-tools.ts`: `checkWriteLimit`, rate limit.
- `src/durable-objects.ts`: `UserState`, `org:<orgId>:user:<userId>`, 20 writes/min, 24h draft alarm.
- `src/import-tools.ts`, `src/queue-consumer.ts`, `src/imports.ts`: Step 12 Queue preserved.
- `src/homepage.ts`, `src/skills.ts`, `src/widgets.ts`, `src/search-tools.ts`, `src/company-tools.ts`, `src/business-tools.ts`: preserved.
- `wrangler.jsonc`: copied then renamed `learn-mcp-step-13`, `stockroom-step-13`, `generate_sales_report`, isolated placeholders.
- `vitest.config.ts`: `cloudflareTest`, `wrangler.jsonc`, 30s timeout.
- Tests use `createMcpHandler`, fake `Queryable`, tenant isolation patterns.

### Workflow design

**Workflow**: `generate_sales_report`  
**Binding**: `SALES_REPORT_WORKFLOW`  
**Class**: `SalesReportWorkflow extends WorkflowEntrypoint<WorkflowEnv, SalesReportParams>` from `cloudflare:workers`  
**Entry**: `src/workflows.ts`, re-exported from `src/index.ts`

**Params** (`SalesReportParams`, Zod-validated; invalid payload `NonRetryableError`):
```ts
{
  orgId: string;            // verified company, never tool input
  userId: string;           // verified user; equals requestedByUserId
  requestedByUserId: string;
  requestId: string;
  requestedAt: string;
  tenantTier: "shared" | "enterprise";
  year: number;
  runId: string;            // report_id + run_id + Workflow instance id
  reportId: string;
  workflowName: "generate_sales_report";
  approvalTimeout: "7 days";
  pageSize: number;         // default 500
}
```

**Execution lifecycle**:
1. `start_sales_report` verifies current membership in D1, applies Step 11 write rate limit, validates `year`/`idempotencyKey`, creates tenant-scoped `reports` row (`queued`) with `ON CONFLICT`, then `env.SALES_REPORT_WORKFLOW.create({ id: runId, params })`; returns run ID immediately. `runId = sr_<sha256(orgId,userId,year,idempotencyKey|requestId)>`; duplicate `idempotencyKey` returns same run / no duplicate workflow.
2. `step.do("verify starter membership", ...)` re-checks starter in D1; `step.do("read starter membership", ...)` again.
3. Stable ordered paging: `step.do("read orders page N", ...)`. `ORDER BY order_date, order_id, product_id`, `LIMIT pageSize+1`, `OFFSET`, `org_id=$1`, `order_date >= year-01-01 AND < (year+1)-01-01`. Queries through `forTenant`.
4. `step.do("compute totals by month product customer", ...)`. Pure `computeSalesSummary`. Order count + line count + units + revenue + `byMonth` + `byProduct` + `byCustomer`.
5. `step.do("save draft report", ...)`. Re-check starter member before write. `UPDATE reports` (`awaiting_approval`, totals/summary/report jsonb).
6. `step.sleep("settle before approval", "10 seconds")`.
7. `step.do("mark awaiting approval", ...)`, then `step.waitForEvent("wait for manager approval", { type: "report-approval", timeout: "7 days" })`. Paused instance uses no CPU.
8. `approve_report` (current admin/owner, own tenant run) re-checks in D1 then `instance.sendEvent({type:"report-approval", payload})`; payload schema validated in workflow; `orgId` must match.
9. `step.do("recheck publish authority", ...)` and `step.do("publish report", ...)`. Inside `publish`, re-check `roleMayApprove(approverRole)`, re-check `checkStarterMember`, re-read report in transaction immediately before `UPDATE`. Idempotent `already published` return. If approver no longer admin/owner or starter no longer member, `markRefused`, `published=false`, `status='refused'`, clear `refusal_reason`, no publish.
10. Failure path `step.do("record workflow failure", ...)`, small safe `error`, rethrow original; no secret logging; `NonRetryableError` for invalid input/authority/tenant mismatch; `step.do` retries `limit=3`, `delay=10 seconds`, `backoff=exponential`, `timeout=5 minutes`; `waitForEvent` timeout 7 days. No `Promise.race`. No nested `step.do`/`step.sleep`. No side effects outside `step.do` except reads of immutable params + step outputs. Hyperdrive connection created inside each `step.do` via `getTenantClient`; not reused across steps. All state rebuilt from `step.do` returns; pages stored as step outputs; no Worker memory.

**Idempotency**:
- `reports` PK `(org_id, report_id)`, unique `(org_id, run_id)`.
- `report_id=run_id`.
- `ON CONFLICT DO NOTHING`.
- read-only pages stable + ordered.
- `save draft`/`publish` `UPDATE ... WHERE org_id...` + re-read.
- publish checks already `published`.
- duplicate `approve_report` already-published returns accepted no duplicate event.
- duplicate `start_sales_report` same `idempotencyKey` returns same run; `Workflow.create` `already_exists` handled.
- no in-memory authoritative state.

**Current step/status tracking**:
- `reports.status`: `queued`, `running`, `awaiting_approval`, `published`, `refused`, `failed`.
- `reports.current_step`, `reports.published`, `reports.published_at`, `reports.refusal_reason`, `reports.error`, `reports.approved_by_user_id`, `reports.approved_at`.
- `get_report_status` also reads Cloudflare `instance.status()` (`queued/running/waiting/waitingForPause/paused/complete/errored/terminated/unknown`) and returns `instanceStatus`, `error`, `output`-backed summary only.
- `finished` true for DB terminal or instance terminal.

## MCP tools

### `start_sales_report`
- Input schema: `{ year?: integer 1900..9999, idempotencyKey?: string 1..100 }`. No `orgId`/`userId`/`requestId`.
- Output `{ result: { runId, workflowName, status, year, orgScoped:true } }`.
- Annotations: `readOnlyHint:false`, `destructiveHint:false`, `idempotentHint:true`, `openWorldHint:false`.
- Requires current company membership + Step 11 `checkWriteLimit`.

### `get_report_status`
- Input `{ runId: string 1..100 }`.
- Output `{ result: { runId, workflowName, status, instanceStatus, currentStep, finished, published, refused, year, refusalReason, error, summary?, report? } }`.
- Annotations `readOnlyHint:true`, `destructiveHint:false`, `idempotentHint:true`, `openWorldHint:false`.
- Requires current membership. Scoped `org_id=ctx.orgId AND run_id=$2`. Other company -> Not found.

### `approve_report`
- Input `{ runId: string 1..100, note?: string max1000 }`.
- Output `{ result: { runId, eventType:"report-approval", accepted, alreadyApproved? } }`.
- Annotations `readOnlyHint:false`, `destructiveHint:false`, `idempotentHint:true`, `openWorldHint:false`.
- Requires current `admin` or `owner` in D1 (not trusting ctx.role alone). Scoped to own company run. Step 11 write rate limit. `approvalEventSchema` `{orgId,userId,requestId,approvedAt,note?}`.
- Workflow re-checks authority immediately before publishing.

## Database changes

**Additive migration** `db/migrations/011_reports.sql`. No drop/truncate. New `reports` table:
`org_id`, `report_id`, `run_id`, `requested_by_user_id`, `request_id`, `idempotency_key`, `workflow_name`, `year`, `status`, `current_step`, `published`, `published_at`, `refusal_reason`, `error`, `totals jsonb`, `summary jsonb`, `report jsonb`, `approved_by_user_id`, `approved_at`, `created_at`, `updated_at`.
PK `(org_id, report_id)`; unique `(org_id,run_id)`; indexes org created/status/requester.
RLS `ENABLE`+`FORCE`, policy `tenant_isolation` `USING`/`WITH CHECK (org_id = current_setting('app.tenant_id', true))`, roles `stockroom_connector`, `stockroom_owner`; connector `SELECT,INSERT,UPDATE`.
No change to existing tables. Step 12 migration `010_imports.sql` preserved; apply `001..011` on isolated Step 13 Neon `step-13` branch only when explicitly approved.

## Cloudflare configuration

`wrangler.jsonc`:
```jsonc
"compatibility_date": "2026-11-27",
"workflows": [{ "name": "generate_sales_report", "binding": "SALES_REPORT_WORKFLOW", "class_name": "SalesReportWorkflow" }]
```
Preserved Step 12 `ORDER_IMPORTS`, `step13-order-imports`, `step13-order-imports-dlq`, `UserState`, `KV`, `DB`, `HYPERDRIVE`, `AI`.
Step 13 placeholders replace Step 12 remote IDs. Step 12 remote IDs not reused. `wrangler types` generated `SALES_REPORT_WORKFLOW: Workflow<...>`.
Official Workflow rules: named steps, `await`, deterministic names, serializable <1MiB outputs, no external mutable state, no non-deterministic outside `step.do`, no side effects outside `step.do`, `NonRetryableError` from `cloudflare:workflows`, `WorkflowEntrypoint` from `cloudflare:workers`, `step.do` config `retries/timeout`, `step.sleep`, `step.waitForEvent`, `instance.sendEvent`, `instance.status`.

## Authentication / tenant isolation

- Existing Better Auth + organization + MCP `mcp()` reused. No independent auth.
- `resolveTenant` re-reads D1 `member` each request; company from verified token, never input.
- `start_sales_report` no org/user args. `approve_report` no approver arg; `ctx.userId`.
- Workflow params verified at creation; `userId===requestedByUserId`; `orgId` in approval must match.
- `forTenant` + RLS on every DB read/write; `app.tenant_id` transaction-local; `org_id` in keys.
- Re-check `getMemberRole` in D1 immediately before consequential actions. `roleMayStartReport` any member; `roleMayApprove` admin/owner. `approve_report` rechecks DB not `ctx.role`.
- Publish re-checks approver admin + starter member + re-read report in transaction. Refusal on lost right.
- Cross-tenant status/approval returns Not found. No secrets in params/results/logs. Safe error strings.
- Step 12 central auth preserved; no new secrets.

## Local development

```powershell
cd step-13-cloudflare-workflows
npm install
# create .dev.vars from .dev.vars.example; never commit secrets
npm run build:widgets
npm run typecheck
npm test
npm run dev
```
MCP endpoint local `http://localhost:8787/mcp`. `@cloudflare/vitest-plugin` + `cloudflare:test`. No remote resources needed for local tests. `npm run migrate` local against `DEV_NEON_MIGRATIONS_URL`; apply `011_reports.sql` only to Step 13 DB after review/approval. `wrangler dev` uses local D1/KV/DO/Workflow/Queue; Hyperdrive `localConnectionString`, `DEV_NEON_URL`, `TEST_EMBEDDER=1`.

## Environment variables / bindings

Required for production auth + DB: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `MCP_RESOURCE_URL`, D1 `DB`, `HYPERDRIVE`, KV `KV`, `AI`, `USER_STATE`, `SALES_REPORT_WORKFLOW`, `ORDER_IMPORTS`, `step13-order-imports`, `step13-order-imports-dlq`.
Local/dev: `DEV_NEON_URL`, `DEV_NEON_MIGRATIONS_URL`, `BETTER_AUTH_*`, `MCP_RESOURCE_URL`, `TEST_EMBEDDER`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE`.
See `.dev.vars.example`. No secrets in source. No Google OAuth added; existing Better Auth email/password + organization + MCP preserved. If central SSO is added later it must reuse same auth service/tenant model, not separate auth.

## Testing

`npm test` (`vitest run`) + `@cloudflare/vitest-plugin`. `npm run typecheck`. `npm run build:widgets`.
Step 13 `tests/workflows.test.ts` + existing full suite. Coverage targets:
- workflow creation/execution + successful completion,
- multi-step + named step order + `step.sleep` + `waitForEvent` + `sendEvent`,
- step persistence/recovery simulation (completed steps not rerun after interruption),
- transient retry success + retry config; invalid `NonRetryableError`,
- failure handling + refusal on starter removed/approver demoted before publish,
- invalid input + malformed payload,
- duplicate requests/idempotency + already-published + no duplicate Workflow create,
- status/current step/result retrieval + finished,
- authn/authz + current admin recheck + unauthorized approval,
- org/tenant isolation + no cross-tenant status/approval + RLS SQL,
- MCP registration/schema/annotations + actual `tools/call` path,
- preserved Step 12 Queue + Step 11 DO tests.
Verified locally in `D:\mcp app\learn-mcp\step-13-cloudflare-workflows`:
- `npm run typecheck` — PASS
- `npm run build:widgets` — PASS
- `npm test` — **15 passed / 2 skipped files; 87 passed / 9 skipped tests; 0 failed** (Vitest cloudflare pool teardown warning after successful close)
- `npx wrangler deploy --dry-run` — PASS; bindings include `SalesReportWorkflow` + `SALES_REPORT_WORKFLOW`; no remote action
- actual MCP `tools/list` + `tools/call` tested in `tests/workflows.test.ts` + `tests/tools.test.ts`.

## Deployment (not performed; explicit approval required)

1. Create **new isolated Step 13** resources (not reuse Step 12): Worker `learn-mcp-step-13`, Workflow `generate_sales_report`, D1 `learn-mcp-step-13-auth`, KV, Hyperdrive `learn-mcp-step-13`, Neon project/branch `step-13`, `step13-order-imports`, `step13-order-imports-dlq`, Step 11-compatible `USER_STATE`, `AI`.
2. Replace `REPLACE_WITH_STEP_13_*`.
3. Apply `001..011` additive migrations on Step 13 Neon only; apply `db/auth-schema.sql` to Step 13 D1 only. No production DB overwrite.
4. Set secrets interactively only after approval: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `MCP_RESOURCE_URL`, plus any provider secrets required by chosen auth. Never expose values.
5. `npm run deploy` only after explicit approval. Smoke `/`, `/api/auth/ok`, unauth `/mcp` 401, OAuth, 24 tools, start→status→approve→published, revocation/demotion tests, dashboard retention.
6. `claude.png`/`chatgpt.png`, tag `step-13-done`, commit/push are **not** done here and require separate approval/repo workflow.

## Known limitations

- No remote deployment/durability dashboard verification; local tests simulate durable recovery/retries but actual Cloudflare Workflow hibernation/redeploy needs live verification.
- No remote migration; `reports` table must exist before production.
- Page results are retained as Workflow step outputs; pageSize bounded; very large years create many deterministic pages; per-step <1MiB kept by paging.
- 7-day approval timeout; timeout failure handling documented; no custom approval notifications outside scope.
- Existing repo note says no reference implementation independently verified; this local Step 13 implementation has not been deployed.
- Preserved `@cloudflare/vitest-plugin` may emit AI binding remote warnings in local tests; not evidence of remote usage.
