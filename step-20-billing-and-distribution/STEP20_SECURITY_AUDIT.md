# STEP20 Security & Billing Audit

Date: 2026-12-04 (local audit/remediation)
Scope: `step-20-billing-and-distribution/` only. No remote deploy/provision/secret changes. No Steps 03–19 modified.

## Test run (safe, local)
Commands run after remediation:
- `npm run build:widgets` PASS
- `npm run typecheck` PASS
- `npm test` PASS
- `npx wrangler deploy --dry-run` PASS

**Exact npm test result:**
- Test Files: **10 passed (10)**
- Tests: **48 passed | 2 skipped (50)**
- Failed: **0**
- Exit code: **0**
- Duration: 63.66s

**Post-test shutdown warning (not a test failure):** `close timed out after 10000ms` / `Tests closed successfully but something prevents Vite server from exiting` after summary. Workers-pool teardown warning; no effect on pass/fail/exit code.

## Remediations applied
- Queue billing fail-open fixed (`src/queue-consumer.ts`): entitlement lookup failures now fail closed (no ack, no processing) and retry via `message.retry()` with backoff; entitlement denial refuses + acks.
- Tasks HTTP metering/enforcement added (`src/index.ts`): `tasks/get|cancel|update` now call `checkAndCountToolCall`. Policy: `tasks/get` and `tasks/cancel` remain available over limit (recovery/control) but are checked/counted when allowed; `tasks/update` is blocked when over limit. Tenant/ownership checks remain in `src/workflows.ts` task handlers.
- Stripe checkout stale-event protection extended (`src/billing.ts`): `checkout.session.completed` now uses stale/out-of-order guard by org (same MAX(created) guard as subscription events) and only marks checkout session completed when apply succeeds.
- Workflow entitlement boundary added (`src/workflows.ts`): mid-run entitlement check before summary (and existing start + before publish checks). Canceled/non-entitled companies are refused.
- Cost confirmation runtime flow added (two-call/form-mode fallback, sealed token): `bulk_import_orders` (`src/import-tools.ts`), `generate_sales_report`, and `start_sales_report` (`src/workflow-tools.ts`) require confirmation token; first call returns `input_required` with estimated usage cost and `confirmationToken` (sealed via HMAC `src/security.ts`), second call verifies token bound to org/user/tool/action/args before execution.

## Findings status

| Area | Status | Evidence | Severity |
|---|---|---|---|
| Central tool billing enforcement | PASS | `src/server.ts` monkey-patches `server.registerTool`; all tool registrations go through gate. `registerAppTool` delegates to registerTool. | - |
| Tasks HTTP billing enforcement | PASS (policy documented) | `src/index.ts` gates `tasks/get|cancel|update`; get/cancel allowed over limit, update blocked. | Low |
| Usage metering atomicity | PASS (DO model) / mocked evidence | `src/durable-objects.ts` CompanyUsage check+consume serialized by DO. Mocked simulation test added; no real DO runtime concurrency test. | Low |
| Company isolation | PASS | DO name `org:<orgId>`; owner binding. | - |
| Stripe signature verification | PASS | `src/billing.ts` verifyStripeSignature HMAC-SHA256 + tolerance. | - |
| Stripe idempotency | PASS | event_id dedupe + DB conflict guard. | - |
| Stripe stale/out-of-order protection | PASS (improved) | checkout.session.completed + subscription events guarded by MAX processed event created per org. | Low |
| Stripe company resolution | PASS | stored checkout session/subscription mapping; metadata not authoritative. | - |
| Queue entitlement fail-closed | PASS | `src/queue-consumer.ts` no ack on billing-check failure; retry; refusal on denied. | - |
| Workflow entitlement boundaries | PASS WITH GAP | checks at start, before summary, before publish. Not every possible internal step boundary. | Low |
| Tenant isolation/RLS | PASS WITH GAP | RLS/FORCE RLS on tenant-owned billing tables (`db/migrations/014_billing.sql`). `stripe_events` has no RLS (server-only dedupe table). | Medium |
| Cost confirmation | PASS WITH GAPS | runtime two-call confirmation for bulk import + generate_sales_report + start_sales_report; sealed token bound to org/user/tool/action/args. No real MCP client elicitation UI integration test; fallback is token round-trip (not MCP `elicitation/create` protocol call). | Medium |
| Test coverage | PASS WITH GAPS | 48 passed/2 skipped. Added mocked remediation tests (queue fail-closed/retry, checkout stale/duplicate, confirmation binding, usage simulation). No real Cloudflare DO runtime concurrency/integration, no real workflow engine integration, no live Stripe/Claude/ChatGPT tests. | Medium |

## Remaining gaps
- No real Cloudflare Durable Object runtime concurrency test (mocked simulation only).
- Cost confirmation uses server-verified sealed token round-trip (form-mode fallback), not a live MCP `elicitation/create` client UI integration test.
- Workflow entitlement is checked at meaningful boundaries (start/mid/publish) but not before every sub-operation.
- `stripe_events` is server-only but lacks RLS (by design for global dedupe).
- Tasks HTTP metering counts allowed operations; over-limit get/cancel are allowed but not consumed (by design) — documented policy.
- No real deployed Stripe webhook E2E, no live Claude/ChatGPT verification.

## Verdict
**PASS WITH GAPS**

High-risk queue fail-open and stale-checkout issues fixed and covered by mocked tests. Core billing/security controls pass local verification; remaining gaps are limited (real DO runtime integration proof, one remaining report-start confirmation path, and live external verification).