# NOTES.md — Stockroom Inventory (Step 21)

**Live MCP URL:** NOT DEPLOYED (no Step 21 Worker deployed). Do not treat as live until a real deployment is verified.

## Project overview
Stockroom Inventory is a Step 21 capstone MCP app for small distributors/retailers. It provides:
- A public landing page (`/`)
- Authenticated web app (`/app/*`) for inventory operations
- An MCP server endpoint (`/mcp`) exposing inventory tools and 5 MCP App widgets
- Multi-tenant data model (organization/company scoped) with Neon Postgres + RLS

Current status: **locally implemented and locally/real-DB-tested in parts; NOT production-ready** (see blockers).

## Architecture (implemented)
- **Runtime:** Cloudflare Worker (`src/index.ts`) serving landing, Better Auth routes (`/api/auth/*`), app API (`/api/app/*`), app pages (`/app/*`), MCP (`/mcp`).
- **Auth:** Better Auth (central, existing architecture) + D1 for auth data; org membership resolved server-side.
- **Tenant context:** Derived server-side from verified session/membership (`src/tenant.ts`); no client-supplied org/user IDs trusted.
- **Business DB:** Neon Postgres via `src/db/pg-client.ts` / Hyperdrive binding; tenant context set transaction-locally with `set_config('app.tenant_id', $1, true)`.
- **Domain layer:** `src/inventory-service.ts` (shared business logic used by web API and MCP tools).
- **MCP:** `src/server.ts` registers widget resources + inventory tools. Widget-backed tools: `show_products`, `show_stock_levels`, `show_reorder_form`, `show_purchase_order`, `inventory_dashboard`.
- **UI:** server-rendered HTML pages (`src/landing-page.ts`, `src/ui/*`) + React MCP widgets (`widgets/src/*` built to `src/widgets/generated.ts`).

## Local setup
1. `cd step-21-capstone-mcp-app`
2. `npm install`
3. Copy `.dev.vars.example` to `.dev.vars` (local only, never commit). Fill required values for your own environment.
4. Build widgets: `npm run build:widgets`
5. Run dev (requires valid Cloudflare/DB bindings as configured): `npm run dev`

## Development / build / test commands
- `npm run build:widgets` — build MCP widgets
- `npm run typecheck` — wrangler types + TS checks
- `npm test` — vitest suite (local/mocked; workers pool)
- `npx wrangler deploy --dry-run` — config dry-run (not a deploy)

## Database migrations (Neon/Postgres)
Migrations (apply in order):
- `db/migrations/001_base.sql`
- `db/migrations/002_inventory_3nf.sql`
- `db/migrations/003_seed_two_companies.sql`

Local script (requires `DATABASE_URL` in environment): `npm run db:migrate` (see `scripts/migrate.ts`).

**Real DB verification note:** migrations/RLS/tenant isolation were verified on an isolated Neon test project (`stockroom-step21-test`, PG17) during Phase 9A. Runtime app role must be NO-BYPASSRLS.

## Environment variable names (names only; no values)
From `.dev.vars.example` / code:
- `BETTER_AUTH_SECRET`
- `BETTER_AUTH_URL`
- `MCP_RESOURCE_URL`
- `DEV_NEON_URL` (local fallback)
- `REQUIRE_SAFE_DB_ROLE` (set `true` to refuse superuser/BYPASSRLS runtime role)
Wrangler bindings/secrets also used by config/runtime: D1 `DB`, Hyperdrive `HYPERDRIVE`, KV `KV`, queue/workflow/DO/AI bindings as configured in `wrangler.jsonc` (Step 21 IDs currently placeholders).

## MCP tools & widgets
Tools include product/supplier/stock/movement/purchase-order CRUD/read tools and widget-backed tools:
- `show_products` (Products table)
- `show_stock_levels` (Stock levels)
- `show_reorder_form` (Reorder form; explicit submit for mutation)
- `show_purchase_order` (PO card; confirmation for status/cancel)
- `inventory_dashboard` (KPI dashboard)

All tool execution is server-side, tenant-scoped, and role-checked.

## Known limitations
- No live Step 21 Worker/Hyperdrive/D1/KV runtime provisioned.
- `neondb_owner` is BYPASSRLS; runtime must use least-privilege NO-BYPASSRLS DB role.
- True parallel concurrency not proven by 2-connection race test.
- Browser E2E not run. Real Claude/ChatGPT MCP host not verified.
- Some non-inventory legacy sales-era modules remain in repo but are not on active inventory MCP surface.

## Troubleshooting
- If tests pass but vitest exits with worker close-timeout, confirm summary shows tests passed (known env issue observed).
- If DB access fails, verify Hyperdrive/DEV_NEON_URL and role privileges; enable `REQUIRE_SAFE_DB_ROLE=true`.
- If RLS blocks unexpectedly, confirm tenant context is set by service transaction (`forTenant`) and role is not BYPASSRLS.
- Never use owner/superuser DB role for app runtime.
