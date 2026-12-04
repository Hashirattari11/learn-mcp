# STEP20 Gap Analysis

## Scope
Local code audit/implementation in `step-20-billing-and-distribution` only. No Steps 03?19 modified. No remote resource creation/deletion/modification. No deploy.

## Checklist

| # | Requirement | Status | Evidence |
|---|---|---:|---|
| 1 | Copy Step 19 to Step 20, preserve architecture, rename worker | PASS (local) | Step 20 folder created; `package.json` name learn-mcp-step-20; `wrangler.jsonc` name learn-mcp-step-20; server name stockroom-step-20. |
| 2 | Three company-scoped plans (Free/Pro/Team) with limits/behavior | PASS (code) | `src/billing.ts` PLANS; monthly limits 200/5000/25000 (assumptions labeled). |
| 3 | Stripe test-mode integration (checkout, webhook, signature verify, sync) | PASS (code) / BLOCKED (live) | `src/billing.ts` createUpgradeCheckoutSession/verifyStripeSignature/handleStripeWebhook; `src/index.ts` `/api/stripe/webhook`; no live Stripe run. |
| 4 | Per-company usage metering DO org:<orgId>, check every tool call | PASS (code) | `src/durable-objects.ts` CompanyUsage; `src/server.ts` monkey-patched registerTool calls checkAndCountToolCall; wrangler binding COMPANY_USAGE. |
| 5 | get_my_plan tool + widget | PASS (code) | `src/billing-tools.ts`, `widgets/src/plan-usage.tsx`, `src/widgets.ts`, build-widgets includes plan-usage. |
| 6 | Elicitation/cost confirmation | PARTIAL | upgrade_plan returns URL-mode checkout link + plain fallback (no card form). Sealed requestState helper added in `src/security.ts`. Cost-confirmation form-mode flow for expensive actions not fully wired into every expensive tool; plain fallback/limit checks exist. |
| 7 | Billing security tests (14 cases) | PASS (local mocked/contract) | `tests/billing.test.ts` 14 tests pass. Some are contract/simulated; not production verification. |
| 8 | DISTRIBUTION.md + ChatGPT-safe config | PASS (docs) | `DISTRIBUTION.md` created with checklists/drafts and ChatGPT no-upgrade-promo rule. |
| 9 | Additive Neon migration + RLS on tenant-owned billing tables | PASS (code) | `db/migrations/014_billing.sql`; RLS+FORCE on company_billing/billing_checkout_sessions/billing_audit. stripe_events global dedupe table server-only. |
| 10 | Live deploy + Claude/ChatGPT + Stripe live test-mode E2E | BLOCKED | No isolated infra/quota; no deployment; no screenshots. |

## Key gaps / risks
- Cost-confirmation elicitation not implemented as a full interactive form-mode flow on every expensive action (import/report) ? would need tool-specific stateful confirmation wiring.
- Stripe webhook handling is implemented but not exercised against real Stripe test events.
- Company usage DO is atomic per company; gate counts every tool call including recovery tools (documented). 
- Existing tool modules not individually refactored; central gate provides enforcement.
