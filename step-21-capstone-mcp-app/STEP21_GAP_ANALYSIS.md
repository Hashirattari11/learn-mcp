# STEP21 Gap Analysis (Audit Only)

Date: 2026-12-04 (local read-only audit)  
Target: `step-21-capstone-mcp-app/`  
Sources read: root `AGENTS.md`, root `README.md` (relevant sections), `step-21-capstone-mcp-app/README.md` (complete), `step-20-billing-and-distribution/README.md` (context), Step 20 code/config/docs, `docs/costs-and-cleanup.md`.

## Official Step 21 topic (confirmed)
**Capstone: A Complete MCP App for a Real Client** â€” build one complete, client-ready MCP app with the simplest design that meets a client's needs. Default product: **Stockroom Inventory** (inventory + purchasing for small distributors/retailers). Learner may choose a different client/domain if the same requirement table is met.

## What the completed Step 21 application is expected to do (confirmed)
- Run as a remote MCP server on Cloudflare Workers (`/mcp`) for one product (Stockroom Inventory by default), not by extending the sales server.
- Serve many companies (tenants) with sign-in, company/role-scoped access, and tenant-isolated data in Neon (RLS).
- Expose MCP tools (good design/annotations/recoverable errors), resources/prompts where chosen, and MCP Apps widgets/screens chosen by model intent.
- Support core inventory/purchasing workflows: products, stock levels/movements, suppliers, purchase orders, reorder flow, KPI dashboard.
- Include security hardening, tests/evals/observability, staging+production deploy/CI/CD/rollback checklist, pricing/cost reasoning, and client handover artifacts.
- Include at least two justified Extra rows (from the table) with NOTES justification/fallback/cost; extras not chosen must be explicitly justified as not needed.

## Exact official requirements (from README)

### Core (must build every Core row)
| # | Requirement | Official expectation | Existing in Step 20 | Gap | Can complete locally? |
|---|---|---|---|---|---|
| C1 | Remote server, good tools | MCP server on Workers; tools for products, stock levels, suppliers, purchase orders; annotations + recoverable errors | Step 20 has MCP server/tools patterns (sales domain) | Replace sales tools with inventory/purchasing domain tools; keep quality/annotations/errors | Yes (code) |
| C2 | Sign-in, many companies | Better Auth + D1 org plugin; company staff/roles (staff, manager) and data per company | Present (Better Auth/D1/org/roles) | Adapt roles/naming to Stockroom Inventory; ensure staff/manager model matches brief | Yes (code/config), remote D1 provisioning blocked |
| C3 | Tenant isolation everywhere | Shared tables with RLS; per-company settings; tenant-scoped keys/objects/messages/runs/events; cross-tenant test suite | Strong patterns exist (tenant context, RLS, DO naming, queue/workflow envelopes) | Apply to new schema/domain; add per-company settings if needed; add cross-tenant suite for new product | Yes (tests/code), real infra blocked |
| C4 | Business data | Products, stock movements, suppliers, purchase orders in schema normalized to 3NF (Neon) | Sales schema only | Design/create new 3NF inventory schema + seed for 2 sample companies; migrations for new Neon project/branch | Yes (SQL/code locally), apply to real Neon blocked |
| C5 | Screens in the chat | Stock table, reorder form, purchase-order card, KPI dashboard; model picks by intent | Widget infra exists (React/ext-apps) but sales widgets | Build 4 inventory widgets + tool/widget descriptions for intent selection | Yes (local build/test) |
| C6 | Safe against attack | Threat model, token audience checks, least-privilege tools, elicitation confirmations before destructive actions, injection test on supplier/order notes | Strong baseline (auth, tenant checks, requestState, billing gates, redaction) | Write SECURITY.md threat model; verify/extend token audience checks; add destructive-action confirmations; add injection test on supplier/order notes | Mostly yes (code/tests/docs), audience config may need env evidence |
| C7 | Proven and observable | Unit+integration tests, eval set for tool+screen choice, structured logs and traces | Vitest tests/logging/observability exist; eval patterns limited | Add domain tests, cross-tenant tests, 25-prompt eval set, tool+screen eval recording, logs/traces review | Local tests/eval scripts yes; real client runs blocked |
| C8 | Production | Staging+production environments, CI/CD, release checklist with rollback | Wrangler/env patterns exist; no Step 21 CI/CD/release checklist | Add staging/prod env config, CI workflow, release checklist + rollback | Files locally yes; real deploy blocked |
| C9 | A price | Monthly price with Cloudflare+Neon costs behind it in CLIENT.md and NOTES.md | Step 20 distribution/pricing notes partial | Produce pricing in CLIENT.md + NOTES.md with cost reasoning | Yes (docs) |

### Extra rows (choose at least 2; justify each chosen/not chosen)
| Extra | Official expectation | Step 20 baseline | Gap if chosen | Local feasibility |
|---|---|---|---|---|
| Reference data + starter prompts | Supplier terms/catalog resources; prompts like "weekly stock check" | MCP resources/prompts patterns likely partial | Implement resources/prompts for inventory domain | Yes |
| Company sign-in (SSO) | Better Auth SSO plugin for company IdP | Not implemented | Add Better Auth SSO plugin/config/UI/docs | Code possible; real IdP/test blocked |
| Enterprise tier | Dedicated Neon DB for one enterprise customer behind tenant router | Tenant tier/router concepts present partially | Implement dedicated DB routing + config + migration across tenant DBs + tests | Code possible; real Neon DB blocked |
| Search by meaning | Supplier terms/return rules/catalog searchable via pgvector; cite/abstain; question set in CI | bge-m3/pgvector/search tools exist (sales) | Re-point to inventory documents; citations/abstain; eval question set in CI | Code/tests possible; real Neon/Workers AI remote binding limits apply |
| Fast, slightly stale data | Supplier catalog/settings cached in KV | KV patterns exist | Add per-company cache keys/TTLs/invalidation | Yes |
| Know-how (skills) | `weekly-reorder-review` skill + per-company playbook served only to that company | Skills infra exists | Add inventory skill + per-company playbook resource/skill scoping | Yes |
| Consistent per-user state | PO draft built over several messages; per-user rate limits | Durable Object UserState exists (sales draft/rate limit) | Replace with PO draft state model | Yes |
| Background work | Bulk import supplier price list/stock count CSV with failed rows reported | Queue/import infra exists (sales) | Adapt CSV schema/validation/import pipeline to inventory domain | Yes |
| Multi-step job with waiting | PO approval: manager approves, order sent, waits for delivery confirmation, reminders | Workflow infra exists (sales report) | New workflow design/events/wait states | Yes (code), real workflow deploy blocked |
| Long-running work standard face | Month-end stock valuation report trackable via Tasks | Tasks patterns exist | New report workflow/task mapping | Yes (code), real runtime blocked |
| Telling client when something happens | `stock.low`, `po.approved`, `delivery.received` events | Event infra exists | Define/emit/poll inventory events with tenant scope | Yes |
| Self-serve plans and billing | Plans per company, usage limits checked every call, Stripe test-mode checkout outside chat, Step 20 billing tests | Implemented in Step 20 (local) | Reuse/adapt for inventory product; keep test-mode only; no live integration | Yes locally; live Stripe deferred |
| Directory listing | Directory submission pack for Claude/ChatGPT directories | DISTRIBUTION.md exists (sales) | Create Step 21-specific distribution pack | Yes (docs) |

## Required deliverables/artifacts (confirmed)
- `step-21-capstone-mcp-app/` all code pushed in fork (process requirement).
- `NOTES.md` starting with live `/mcp` URL (URL blocked until deploy); must include architecture, evaluation results, setup steps, demo script, price, and required-reading paragraph (sell work not software) + defense video link.
- `CLIENT.md` with discovery notes (30-min interview), one-page proposal (scope/out of scope), price with costs behind it, live demo feedback notes, 5 acceptance tests in client words marked pass/fail.
- `SECURITY.md` with threat model and test for each risk (from build prompt 7).
- `DISTRIBUTION.md` if directory-listing extra chosen.
- Screenshots `claude.png`, `chatgpt.png` in step folder showing at least 3 different screens chosen from intent in Claude and ChatGPT.
- Demo video (<=3 min) link in NOTES; defense recording (<=10 min) link in NOTES.
- Tag `step-21-done` and submission form update (process, not code).

## Dependencies / prerequisites (confirmed)
- Step 20 completed foundation (locally complete with documented gaps) and all prior steps conceptually.
- Step 20 codebase is the allowed starting skeleton (copy then rename/remove sales-specific code).
- New D1 database for Step 21 auth; new Neon project or branch for Step 21 data.
- Cloudflare Worker `learn-mcp-step-21`; isolated bindings/resources per step.
- Claude/ChatGPT for manual eval/screenshots; GitHub Desktop for commits/tagging by user.

## Security implications (confirmed)
- Must preserve single central Better Auth service/shared sessions; no second permanent auth system.
- No org/user IDs accepted from tool input; tenant from verified token only.
- RLS/tenant scoping on every business query/object/key/message/run/event.
- Token audience checks, least-privilege tool annotations, destructive-action confirmations (elicitation/requestState pattern), injection test on supplier and order notes.
- Cross-tenant tests required (minimum two sample companies; plus dedicated-DB company if enterprise extra chosen).
- Stripe only test mode if billing extra chosen; no live secrets/payments.

## Testing requirements (confirmed/inferred from README)
- Unit + integration tests.
- Cross-tenant isolation suite (2+ companies).
- Injection test for supplier/order notes.
- Eval set of 25 realistic prompts (stockroom worker + manager) with expected tools/screens; run in claude.ai, Claude Desktop, ChatGPT; record results in NOTES.
- Build/typecheck/tests must pass locally; deploy/release checklist for production.

## Infrastructure requirements (confirmed)
- Cloudflare: Worker, D1, KV, Hyperdrive binding, Queues, Workflows, Durable Objects, Workers AI binding (if search/AI used), observability.
- Neon: new project or branch for Step 21 data; migrations; pgvector if search extra chosen.
- Secrets/env: Better Auth secrets/URLs, Neon/Hyperdrive connection, Stripe test secrets only if billing extra chosen.
- CI/CD (GitHub Actions or equivalent) for staging/production deploys.

## Current readiness summary (updated after Phase 0â€“7)
- **Phase 0 complete (local):** Step 20 skeleton copied into Step 21; renamed to `learn-mcp-step-21`; isolated wrangler config/placeholders; Step 20 sales migrations replaced with Step 21 inventory migrations.
- **Phase 1 complete with gaps (local):** 3NF inventory schema + RLS/FORCE RLS + deterministic two-company seed added (`db/migrations/001-003`). Local/static+mocked tests added (`tests/phase1-schema.test.ts`).
- **Phase 2 complete with gaps (local):** Inventory domain services + core MCP tools implemented (`src/inventory-service.ts`, `src/inventory-tools.ts`); server registration surface now exposes only Stockroom Inventory tools.
- **Phase 3 complete with gaps (local):** Authenticated SaaS application shell, route guards, and dashboard foundation implemented (`/app`, `/app/dashboard`, placeholder future routes). No fake metrics; dashboard shows honest unavailable/empty states when live DB is not connected.
- **Phase 4 complete with gaps (local):** Public landing page implemented at `/` with required sections/CTAs, mobile nav, SEO metadata, illustrative product preview, and transparent pricing-coming-soon section. Protected `/app/*` routes remain guarded.
- **Phase 5 complete with gaps (local):** Authenticated inventory pages implemented (Products, Stock Levels, Stock Movements, Low Stock, Suppliers, Purchase Orders, Reorder) with server-side API routes calling existing domain services. Mocked service/API tests added.
- **Phase 6 complete with gaps (local):** 5 MCP inventory widgets implemented (products table, stock levels, reorder form, purchase order card, KPI dashboard), widget-backed MCP tools/resources registered, deterministic intent selector + 25-prompt eval added (25/25 pass).
- **Phase 7 complete with gaps (local):** Security hardening pass completed. KPI dashboard fixed to aggregate SQL counts; API UUID/content-type validation added; `SECURITY.md` created; security regression tests added. Real DB RLS execution, browser E2E, real MCP host, and deploy remain unverified.
- **Verification (local):** `npm run typecheck` PASS (exit 0), `npm test` PASS (exit 0, 13 files / 72 passed / 1 skipped), `npm run build:widgets` PASS (exit 0), `npx wrangler deploy --dry-run` PASS (exit 0).
- **Still missing:** live MCP host verification, analytics/admin/AI extras, CI/CD, deploy/client evidence, >=2 extras implemented/justified, real DB/browser/deploy verification.
- **Blocked:** real Neon/Cloudflare provisioning, migration apply, deploy, live Claude/ChatGPT eval/screenshots, Stripe live integration (deferred).

## Verdict
**NOT PRODUCTION READY / READY WITH BLOCKERS**. Phases 0â€“7 implemented locally with mocked/local verification; real Postgres RLS execution, live MCP host/browser verification, and deployment evidence are still required.







## Post-productization pass (2026-12-04)
- Added/expanded honest SaaS UI pages (Analytics/Sales/Orders/AI Assistant/MCP Tools/Team/Settings) and improved sign-in branding. No fake sales/AI/billing data.
- Still blocked: CF staging provisioning+deploy (no Step 21 D1/KV/Hyperdrive resources; no authorized secret wiring), live browser E2E, real MCP host, true parallel concurrency, customer sales-order schema/module.

## Phase 10A (2026-12-04)
- D1 dependency audit: D1 REQUIRED (Better Auth + tenant/role resolution). No safe removal/reuse. CF free-tier D1 max reached. Hyperdrive not created (secret-safe wiring). KV Step 21 staging namespace exists.
- Tests: 72 passed, 1 skipped, 0 failed; vitest process exits 1 due close-timeout (known harness issue). Typecheck/build pass.
