# STEP20 Remediation / Implementation Report

## Scope
Step 20 only (`step-20-billing-and-distribution`). No Steps 03–19 modified. No remote deploy/provision/secret changes.

## Security remediations applied (Phase 1)

### 1) Queue billing fail-open (HIGH) — fixed
- File: `src/queue-consumer.ts`
- Change: billing entitlement lookup failures no longer allow processing. On lookup error the message is **not acked** and is retried (`message.retry`, backoff by attempts). Entitlement denial still refuses the import and acks.
- Tests: `tests/billing-remediation.test.ts` covers entitlement denied (ack, no retry) and lookup failure (retry, no ack).

### 2) Tasks HTTP metering/enforcement — fixed
- File: `src/index.ts`
- Change: `tasks/get`, `tasks/cancel`, `tasks/update` pass through `checkAndCountToolCall`.
- Policy (documented): `tasks/get` and `tasks/cancel` remain available over limit (recovery/control); `tasks/update` is blocked when over limit. Task ownership/tenant checks remain in `src/workflows.ts`.
- Note: over-limit get/cancel are allowed; usage is only consumed when the DO allows the call.

### 3) Stripe checkout stale-event protection — fixed
- File: `src/billing.ts`
- Change: stale/out-of-order guard extended to `checkout.session.completed` (same org MAX processed billing-state event guard). Checkout session is marked completed only when state apply succeeds. Trusted stored session/subscription mapping remains authoritative.

### 4) Workflow entitlement boundaries — fixed
- File: `src/workflows.ts`
- Change: added mid-run entitlement check before summary (in addition to existing start and pre-publish checks). Canceled/non-entitled companies are refused.

### 5) Cost confirmation — fixed for required expensive flows (runtime server-verified)
- Files: `src/import-tools.ts`, `src/workflow-tools.ts`, `src/security.ts`
- Change: `bulk_import_orders`, `generate_sales_report`, and `start_sales_report` require sealed confirmation token (two-call form-mode fallback). First call returns `input_required` with estimated usage cost and token; second call verifies HMAC-sealed token bound to org/user/tool/action/args and TTL before execution.
- Gap: no live MCP `elicitation/create` client UI integration test; fallback contract is implemented and server-verified.

### 6) Tests added
- `tests/billing-remediation.test.ts` (mocked/local): queue entitlement denied fail-closed; queue lookup failure retry/no-ack; checkout stale/out-of-order; checkout duplicate idempotency; confirmation token binding/tamper/replay prevention; 20-call usage simulation; two-company isolation simulation.
- Existing `tests/billing.test.ts` still passes.

## Verification (actual)
- `npm run build:widgets`: PASS
- `npm run typecheck`: PASS
- `npm test`: PASS — **10 test files passed, 48 passed, 2 skipped (50)**; exit 0. Post-test workers-pool close timeout after summary (not a test failure).
- `npx wrangler deploy --dry-run`: PASS

## Remaining gaps
- No real Cloudflare DO runtime concurrency integration test.
- Cost confirmation is server-verified token round-trip (not live MCP elicitation UI integration).
- Workflow not rechecked before every internal sub-operation (meaningful boundaries covered).
- `stripe_events` table has no RLS (server-only global dedupe by design).
- No live Stripe/deploy/Claude/ChatGPT verification.

## Verdict
**PASS WITH GAPS**