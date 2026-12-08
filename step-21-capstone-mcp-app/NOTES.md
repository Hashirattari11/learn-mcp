# NOTES.md - Stockroom Inventory (Step 21)

**Live MCP URL:** https://learn-mcp-step-21-staging.hashirattari73.workers.dev/mcp

**Live app URL:** https://learn-mcp-step-21-staging.hashirattari73.workers.dev

## Project overview

Stockroom Inventory is Step 21's capstone MCP app for small distributors and retailers. It gives a company:

- a public landing page and an authenticated web workspace (`/app/*`),
- a remote MCP server (`/mcp`) with inventory and purchasing tools,
- MCP Apps widgets (products table, stock levels, reorder form, purchase-order card, KPI dashboard),
- multi-tenant data in Neon Postgres with row-level security,
- Better Auth sign-in with one organization per user and company-scoped roles.

## Architecture (implemented)

```mermaid
flowchart LR
  U[User in Claude / ChatGPT / browser] -->|OAuth or session| W[Cloudflare Worker learn-mcp-step-21-staging]
  W --> BA[Better Auth API /api/auth/*]
  BA -->|auth data| N[(Neon Postgres stockroom-step21-test)]
  W --> M[MCP endpoint /mcp]
  M --> T[Inventory tools + MCP Apps widgets]
  T -->|tenant-scoped SQL| N
  W --> A[App pages /app/* and JSON API /api/app/*]
  A -->|session + org membership| BA
  A -->|tenant-scoped SQL| N
  W --> KV[Workers KV - company settings cache]
  W --> DO[Durable Objects - per-user drafts and rate limits]
  W --> Q[Queue - order events]
  W --> WF[Workflow - inventory report]
```

### Key decisions

- **Better Auth stays the center of identity.** Organizations and memberships live in Better Auth's tables; tenant resolution reads the authenticated user's membership server-side (`src/tenant.ts`). No org/user id is ever accepted from tool input.
- **Business data in Neon with RLS.** Every tenant table carries `org_id`; `forTenant()` sets `app.tenant_id` transaction-locally, and policies enforce `USING`/`WITH CHECK`. Runtime role is `stockroom_app_test` (`rolsuper=false`, `rolbypassrls=false`), verified on the live database. `neondb_owner` is never used at runtime.
- **3NF inventory schema.** Suppliers, products, stock, movements, purchase orders/items, customers, sales orders/items, with FKs, uniques and checks (see `db/migrations/002_inventory_3nf.sql` and `004_sales_orders.sql`).
- **MCP Apps for screens.** Widget-backed tools return structured content and point at `ui://` resources; the model selects the screen from intent. A deterministic intent selector (`src/intent-selection.ts`) is the eval harness for that choice.
- **Serverless Postgres driver with real transactions.** `@neondatabase/serverless` Pool over WebSockets holds one connection per transaction so RLS context and queries share a session.

### Architecture deviations from the official example (documented honestly)

1. **Auth database: Neon Postgres instead of D1.** The Cloudflare account is at the free-tier D1 limit (10/10 databases, all used by Steps 03-20). Under the owner's MASTER EXECUTION ORDER, Step 21 migrated Better Auth storage to the existing isolated Neon project `stockroom-step21-test` through a Postgres-backed D1-style adapter (`src/db/auth-db.ts`). Better Auth, sessions, organizations, memberships, tenant resolution and roles are preserved. D1 is not used by Step 21.
2. **No Hyperdrive binding.** The account also reached its Hyperdrive limit (10). Staging uses the Neon serverless driver with `DEV_NEON_URL` as a Worker secret. The tenant/RLS model is unchanged; only the connection path differs.
3. **KV namespace** `stockroom-step21-staging-kv` is Step 21's own namespace (preserved).

## Core requirements

| Core requirement | Implementation | Evidence |
|---|---|---|
| Remote server, good tools | Cloudflare Worker + MCP SDK `createMcpHandler`, `/mcp` | Live URL; 401 unauthenticated; tool registrations with annotations |
| Sign-in, many companies | Better Auth + organization plugin, roles | Live sign-up/sign-in; org + admin membership created per user |
| Tenant isolation everywhere | `resolveTenant`, `forTenant`, RLS, tenant-scoped KV/DO/queue names | Live cross-tenant test: other org gets 404 on read/update/delete, empty list |
| Business data | Products, stock, suppliers, purchase orders in Neon | Live CRUD through `/api/app/*` |
| 3NF schema | `002_inventory_3nf.sql`, `004_sales_orders.sql` | FKs, uniques, checks, generated line totals |
| Screens in chat | 5 MCP Apps widgets + intent descriptions | `show_products`, `show_stock_levels`, `show_reorder_form`, `show_purchase_order`, `inventory_dashboard` |
| Safe against attack | Threat model, audience check, least privilege, sealed confirmations, injection handling | `SECURITY.md`, `tests/phase7-security.test.ts`, `tests/security.test.ts` |
| Proven and observable | 89 unit/integration tests (1 skipped), structured logs, intent eval | `npm test`, `src/observability.ts` |
| Production | Staging deployed; production not deployed (needs approval); CI + rollback docs | `STEP21_RELEASE_AND_ROLLBACK.md` |
| A price | $19/$49/$99 monthly plans, Free Beta | `CLIENT.md`, billing page |

## Extra requirements selected (and why)

| Extra | Customer need | Why simpler is not enough | Running cost |
|---|---|---|---|
| Workers KV caching | Company settings (currency, fiscal year, playbook) are read on many calls | Hitting Postgres every time adds latency and cost; KV gives fast, tenant-keyed reads with DB as source of truth | Free tier: 100k reads/day, 1k writes/day; $0 at this scale |
| Durable Objects | A purchase-order draft across messages, and per-user write rate limits | Stateless Workers cannot serialize per-user state; a DO gives one strongly consistent object per user | Free tier includes DO usage; Workers Paid is $5/month if limits are exceeded |
| Skills over MCP | A `weekly-reorder-review` procedure plus a per-company playbook | Re-explaining the procedure in each prompt is error-prone; a skill is served only to its company | $0 extra (runs in the Worker) |
| Self-serve billing | Plans per company with usage limits on every call, and Stripe test-mode checkout | Manual invoicing does not scale and cannot enforce limits per call | Stripe: 2.9% + $0.30 per successful charge; no monthly fee |

The web app also includes real Sales Orders and Customers (Neon-backed) and a floating data-backed chat widget (no AI model connected; it answers from real workspace records).

## Extras not selected (one line each)

- **Reference data and starter prompts:** resources/prompts are useful but the widget tools already cover the core flows; not required for the client's first release.
- **Company sign-in (SSO):** no customer has asked for an identity provider yet; Better Auth's SSO plugin can be added later.
- **Enterprise tier:** no customer requiring a dedicated database yet; the tenant router keeps the door open.
- **Search by meaning:** this build has no document corpus or pgvector tables; inventory search by SKU/name is sufficient. Not faked.
- **Background CSV import (Queues):** the queue binding exists, but the import tables are not part of this deployment; not claimed.
- **Purchase-order approval (Workflows):** the Workflow binding exists; the approval tables and MCP tools are not wired in this build.
- **Tasks and Events:** code exists from earlier steps, but their tables are not in this deployment; not claimed.
- **Directory listing:** the product is not submitted to a directory yet; a submission pack is out of scope for this release.

## Evaluation results

- 25-prompt stockroom eval set: `evals/prompts.json`.
- Local intent-selection run: **25/25 PASS** (`tests/phase6-intent-eval.test.ts`, `npx vitest run`).
- Real Claude / ChatGPT host runs: **BLOCKED** (no interactive authenticated MCP session in this environment). Files `evals/results-claude.md` and `evals/results-chatgpt.md` say so; they are not claimed as passed.
- Full details: `evals/step21-local-results.md`.

## Setup steps for a new client

1. Sign in at `/sign-in` with a company account (the first user of an account gets an organization and admin membership automatically).
2. Open `/app/billing` to see the plan (Free Beta by default) and upgrade when Stripe is configured.
3. Invite staff from the Team page / `invite_member` (admin).
4. Create suppliers, then products, then receive stock movements.
5. Create purchase orders from `/app/purchase-orders` or the reorder form.
6. Connect Claude: `/app/mcp-tools` shows the MCP URL and copy button; add it as a custom connector and approve access.

## Known limitations and fallbacks

- **Claude/ChatGPT host integration not verified in this environment.** The MCP endpoint is live and enforces auth (401), but a real OAuth connection from a host has not been executed here. Fallback: the full web app.
- **Stripe not configured.** Checkout/portal return `BILLING_NOT_CONFIGURED` until the owner adds the Stripe test key and price IDs. Entitlements still enforce Free Beta limits.
- **AI Assistant removed** at the owner's request and replaced by the floating chat widget, which answers from real data (low stock, POs, sales orders, movements) with no AI model.
- **No customer sales module beyond Sales Orders:** sales orders are distinct from supplier purchase orders; no fake "customer pipeline" exists.
- **No annual billing**, by product rule.
- **Auth tables are not RLS-protected** (Better Auth owns them); access is gated by Better Auth sessions, and tenant tables all have RLS.
- **Vitest close warning:** tests pass (exit code 0 at the last full run) but workerd/Miniflare file handles delay Vite shutdown (`close timed out after 10000ms`). No application-level open handle was identified by the hanging-process reporter.

## Three-minute demo script

1. **0:00-0:20** Landing page: what Stockroom Inventory does.
2. **0:20-0:50** Sign in, dashboard: real counts, low stock, recent movements.
3. **0:50-1:30** Products: add a product; Stock Movements: receive 5 units; show the updated on-hand and low-stock list.
4. **1:30-2:10** In Claude (when connected): "Show my products" -> products table; "Which products need restocking?" -> stock levels; "Help me reorder" -> reorder form. Fallback: the same pages in the web app.
5. **2:10-2:40** Purchase order: open a PO, show server-calculated totals; attempt cancel -> sealed confirmation required. Billing page: Free Beta, plan cards.
6. **2:40-3:00** MCP Tools page: copy the MCP URL; mention tenant isolation (RLS + NO-BYPASSRLS role) and the honest limits.

## Suggested monthly price and reasoning

Suggested: **Starter $19/month** for a small stockroom (up to a few thousand tool calls), **Growth $49/month** for a busy team, **Business $99/month** for high usage. Fixed costs are near zero at this scale (Cloudflare free tier, Neon free/low compute, KV/DO within free limits), so the price reflects support and usage headroom rather than infrastructure. A client that avoids one stockout per month already gets more value than $19.

## Service to sell first, target customer, price per result

I would sell the **weekly reorder review** first: for a small distributor with 10-50 SKUs, I set up their stockroom, import their catalog and run a weekly low-stock/reorder review. Target customer: owner-operators of small distributors/retailers already using Claude or ChatGPT. Price per result: **$49/month per company (Growth)** for up to ~25,000 tool calls, or a **$499 setup + $49/month** for a done-with-you onboarding. The result is a reviewed reorder list every week, not software licenses.

## Claude / ChatGPT test evidence

- Claude / Claude Desktop: owner supplied three screenshots in this folder (`claude.png`, `claude (1).png`, `claude (2).png`). The authenticated host connection itself was not executed by the agent, so tool execution in Claude remains unverified by me.
- ChatGPT custom MCP server: **NOT VERIFIED** in this environment (no chatgpt.png).
- What was verified: the deployed `/mcp` endpoint responds and rejects unauthenticated calls (401), and all host-independent behavior is covered by local tests.

## Video links

- Demo video: **PENDING** (not recorded). Shot list and script: `STEP21_DEMO_AND_DEFENCE.md`.
- Project defence video: **PENDING** (not recorded). Outline: `STEP21_DEMO_AND_DEFENCE.md`.
- Intended local file names when recorded: `demo-stockroom-step21.mp4` and `defence-stockroom-step21.mp4` (uploaded unlisted; links go here, files are not committed).

## Commands

- `npm run build:widgets` - build MCP widgets
- `npm run typecheck` - wrangler types + TypeScript checks
- `npm test` - Vitest suite in the Workers runtime
- `npm run deploy:staging` - deploy to staging
- `npm run stripe:setup` / `stripe:verify` - create/verify Stripe monthly prices (needs a test key)
