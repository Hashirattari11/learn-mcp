# Step 20 ? Billing and Distribution

## Status (local freeze)
- **LOCALLY COMPLETE WITH DOCUMENTED GAPS — READY FOR STEP 21 (local scope).**
- Live MCP URL: **BLOCKED (not deployed)**. Cloudflare D1/Hyperdrive quota limits prevent provisioning isolated Step 20 resources; no existing resources were deleted/modified/upgraded. Dry-run only.

## What was built
- Copied Step 19 into Step 20 (excluded README, NOTES, node_modules, .wrangler, dist, .dev.vars, generated temp, Step 19 reports/screenshots/preview).
- Renamed worker/package/server to `learn-mcp-step-20`.
- Added company-scoped billing model in Neon (additive migration `db/migrations/014_billing.sql`): `company_billing`, `billing_checkout_sessions`, `stripe_events` (dedupe), `billing_audit`; RLS enabled+forced on tenant-owned billing tables.
- Added `CompanyUsage` Durable Object named `org:<orgId>` for monthly per-company tool-call metering (atomic check+consume).
- Added central billing gate in `src/server.ts` (monkey-patched `server.registerTool`) so every MCP tool call is counted/checked before execution; recovery tools (`get_my_plan`, `upgrade_plan`) remain callable over limit but still counted.
- Added Stripe test-mode integration (`src/billing.ts`): checkout session creation (owner/admin only, server-side, session stored against company), webhook endpoint `POST /api/stripe/webhook` with signature verification, event dedupe, stale-event ignore, company lookup by stored checkout session/subscription mapping (not trusted metadata), tenant-scoped plan update via `forTenant`.
- Added `get_my_plan` tool + `plan-usage` widget and `upgrade_plan` tool (URL-mode checkout link/plain fallback; no card fields in chat).
- Added runtime billing entitlement checks in queue consumer and workflow start/publish (stops queued/running work when subscription canceled/not entitled).
- Added sealed requestState HMAC helper in `src/security.ts` (Step 16 pattern) for confirmation/elicitation flows.

## Plan design (ASSUMPTIONS - test mode, not measured infra costs)
| Plan | Price (test assumption) | Monthly tool-call allowance | Included | Over limit | Upgrade |
|---|---:|---:|---|---|---|
| Free | $0 | 200/company/month | Core tools, dashboard/widgets, get_my_plan | Blocked with clear message + upgrade link; resets next UTC month | owner/admin -> Pro/Team |
| Pro | $29/mo | 5,000/company/month | Free + normal imports/reports/workflows | Blocked with upgrade link | owner/admin -> Team |
| Team | $99/mo | 25,000/company/month | Pro + higher cap | Blocked with reset/support message | owner/admin manage |

Limits are usage guardrails (assumption), not Cloudflare/Neon cost parity.

## Verification (actual)
- `npm install` PASS (warnings only).
- `npm run build:widgets` PASS (7 widgets incl. plan-usage).
- `npm run typecheck` PASS.
- `npm test` PASS (9 files, 41 passed, 2 skipped). Includes `tests/billing.test.ts` (14 cases). Vitest close-timeout after tests completed (known workers pool issue).
- `npx wrangler deploy --dry-run` PASS (structural; Step 20 placeholders for D1/KV/Hyperdrive).

## Tested locally
- `npm install` PASS.
- `npm run build:widgets` PASS (exit 0).
- `npm run typecheck` PASS (exit 0).
- `npm test` PASS (exit 0): 10 files passed, 48 passed, 2 skipped, 0 failed. Post-test workers-pool close-timeout warning after summary only.
- `npx wrangler deploy --dry-run` PASS (exit 0).

## Mocked / not real-runtime integration
- Stripe webhook/checkout behavior covered by mocked/local tests (signature, dedupe, stale-event, stored-session mapping).
- Queue fail-closed/retry and cost-confirmation token checks covered by mocked/local tests.
- 20-concurrent usage and two-company isolation covered by mocked local simulation (not real Cloudflare DO runtime concurrency).
- No real Stripe dashboard config, real Checkout session, real payment transaction, or real webhook delivery.
- No live Claude/ChatGPT MCP integration.

## Requires real infrastructure / deliberately postponed
- Provision isolated Step 20 Cloudflare/Neon resources (D1/KV/Hyperdrive/Queue/Workflow/DO) and deploy.
- Configure Stripe test-mode dashboard products/prices/webhook endpoint/secrets and run real checkout/webhook E2E.
- Live `/mcp` verification and genuine Claude/ChatGPT screenshots.
- Any paid plan upgrades, remote resource deletion/modification, or Steps 03–19 changes.

## Blocked / not live-verified
- No Step 20 Cloudflare/Neon resources provisioned (D1/Hyperdrive quota limits; no deletions/upgrades authorized).
- No deployment, no live `/mcp` URL, no real Stripe test-mode checkout/webhook against deployed endpoint.
- No Claude/ChatGPT live MCP connection tests; no genuine `claude.png`/`chatgpt.png`.
- Step 19 prior blockers remain unchanged.
- Payment integration was **deliberately deferred** (test-mode code/placeholders kept intact; no live transactions).
