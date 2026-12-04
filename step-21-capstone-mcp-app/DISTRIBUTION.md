# DISTRIBUTION.md — Stockroom Inventory (Step 21)

## Status
Documentation only. No deployment performed. No live credentials/URLs invented.

## Cloudflare Worker deployment architecture
- Single Worker entry: `src/index.ts`.
- Routes/paths: `/` (landing), `/app/*` (protected app), `/api/auth/*` (Better Auth), `/api/app/*` (authenticated JSON API), `/mcp` (MCP server).
- Static/widget assets are bundled/generated into worker deliverable (`src/widgets/generated.ts`).

## Hyperdrive / database requirements
- Neon Postgres business DB (isolated Step 21 project/branch for test/staging/prod as appropriate).
- Hyperdrive binding `HYPERDRIVE` for runtime pooling.
- **Runtime DB role MUST be least-privilege with `rolsuper=false` and `rolbypassrls=false`.** Do not use `neondb_owner`/BYPASSRLS for app runtime.
- Set `REQUIRE_SAFE_DB_ROLE=true` to enforce runtime role guard.

## Environment / secret configuration (names only)
Configure via Wrangler secrets/env (never commit values):
- `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `MCP_RESOURCE_URL`
- DB/Hyperdrive binding (`HYPERDRIVE`) and local `DEV_NEON_URL` for dev fallback
- `REQUIRE_SAFE_DB_ROLE`
- Any existing binding-required vars per `wrangler.jsonc`/code (D1/KV/AI/queues/workflows/DO)

## Migration procedure
1. Select isolated target DB/branch (never production for destructive tests).
2. Apply in order: `001_base.sql`, `002_inventory_3nf.sql`, `003_seed_two_companies.sql` (seed only for dev/test).
3. Verify RLS enabled/forced and role privileges.
4. Record migration evidence.

## Staging/production prerequisites
- Provision isolated Step 21 D1/KV/Hyperdrive/Worker/queues/workflows/DO bindings (replace placeholders).
- Configure secrets and correct base URLs.
- Confirm NO-BYPASSRLS runtime role.
- Run smoke tests: auth, /app pages, API, /mcp, widget rendering, tenant isolation.

## CI/CD expectations
- CI should run: widget build, typecheck, tests, and deploy dry-run.
- Staging deploy only from authorized environment with approved secrets/bindings.
- Production deploy requires verified staging smoke + rollback plan. (Not executed.)

## Rollback procedure
- Keep previous Worker version available for rollback.
- Roll back Worker deployment first; do not destructive-roll back DB.
- For DB issues, use forward-only migrations/fixes.
- Re-run smoke tests after rollback.

## MCP client connection instructions (implementation-supported)
- MCP endpoint path: `/mcp` on deployed Worker URL (when deployed).
- Auth uses existing Better Auth/OAuth MCP flow; unauthenticated requests should receive auth challenge.
- Real Claude/ChatGPT host connection: **NOT VERIFIED** in this workspace.

## Implemented / locally verified / live verified
- **Implemented:** Worker routes, MCP tools/widgets, auth/tenant domain logic, migrations.
- **Locally verified:** typecheck/tests/widget build/wrangler dry-run pass.
- **Real DB verified (isolated):** migrations/RLS/tenant isolation on `stockroom-step21-test` (NO-BYPASSRLS role).
- **Live verified:** none (no Step 21 deploy/browser/MCP-host runtime evidence).
