# Step 06 — Production Data Tools on Neon

**Live `/mcp` URL:** _not deployed. No production URL has been invented._

## What was implemented

- Step 05 code copied into `step-06-neon-production/`; Worker renamed to `learn-mcp-step-06`. D1 auth from Step 04 is preserved unchanged.
- `pg` 8.23.1 with `@types/pg` is the runtime driver, used through Cloudflare Hyperdrive in production (`env.HYPERDRIVE.connectionString`) and directly against the dev branch locally (`DEV_NEON_URL`). Hyperdrive is configured with caching disabled.
- `db/roles.sql` creates `stockroom_owner` (migrations) and `stockroom_connector` (application queries, `NOBYPASSRLS`, no CREATE, no TRUNCATE) on each branch.
- `db/migrations/005_rls.sql` enables and forces RLS on all five business tables and four staging tables, with connector policies using `USING` and `WITH CHECK` on `current_setting('app.tenant_id', true)`.
- `forTenant(ctx, fn)` opens a transaction, sets the tenant with `set_config('app.tenant_id', $1, true)`, runs the tool's queries, commits, and rolls back on error. The company comes only from the verified token; no tool accepts an org id.
- Tools: `describe_schema`, `answer_business_question`, `compare_designs`, `list_orders` (date/customer/product filters, keyset cursor pagination), `get_sales_summary` (month/product/customer totals), `create_order` (validated, transactional, copies current `list_price` into `unit_price`).

## Why pooling matters, and why caching is unsafe here

A Worker is short-lived and may handle many concurrent MCP calls. Opening a new Postgres connection for each call would exhaust Neon's connection limit. Hyperdrive pools connections globally and creates them close to the database, so a fresh `pg` `Client` per request is cheap.

Hyperdrive query caching is **off**: its cache does not include the per-transaction `app.tenant_id`. A read cached for company A could be served to company B, bypassing RLS at the cache layer. Disabling caching keeps the pooling benefit while guaranteeing fresh, tenant-filtered reads.

## Security gaps closed

- Identical generic "Not found." errors for missing and unauthorized rows.
- Errors never include row values or connection strings; logs do not contain business rows.
- No `SECURITY DEFINER` functions, no views or materialized views for the connector.
- Neither role has `TRUNCATE` (RLS does not apply to `TRUNCATE`).
- The connector cannot change schema; it has no `BYPASSRLS`.

## Tests

- `for-tenant.test.ts` — BEGIN/set_config/COMMIT/ROLLBACK and parameter binding.
- `queries.test.ts` — all ten questions bind `org_id`; keyset pagination; summary queries; transactional order insert with copied price.
- `tools.test.ts` — tool surface and annotations.
- `auth-tenant.test.ts` — Step 04 auth, company and admin role preserved; 401 challenge.
- `data-matrix.test.ts` — detects three planted bugs (missing WHERE, policy without WITH CHECK, query outside forTenant); when `DEV_NEON_URL` is present, checks every business table across two companies and refuses another company's write.

## Safe local verification audit (this session)

Read-only audit of `step-06-neon-production/`. Nothing in this audit touched production data, ran migrations, deployed, or executed any write against a non-development branch.

### Automated checks (this session)

- `npm run typecheck` (wrangler types && tsc --noEmit): **PASS** — no TypeScript errors.
- `npm test` (vitest): **PASS** — 6 test files, 18/18 tests passed.
- `npm audit --audit-level=high`: **0 vulnerabilities**.

### Which tests need a live Neon connection

- `tests/isolation-matrix.test.ts` (5 tests) and the live tests of `tests/data-matrix.test.ts` need `DEV_NEON_URL` plus `DEV_NEON_MIGRATIONS_URL` from the gitignored `.dev.vars` (pointing at the development branch `step6-dev`); without them those tests skip. With them set, they ran and passed.
- `tests/tools.test.ts`, `tests/queries.test.ts`, `tests/for-tenant.test.ts` use fake queryables, so they need no live Neon.
- `tests/auth-tenant.test.ts` uses the local D1 through the Cloudflare vitest plugin, so it needs no live Neon.

### Live safe verification on the development branch

- Local database connection (`DEV_NEON_URL` through the Neon serverless driver, `DEV_NEON_MIGRATIONS_URL` for owner checks): **PASS** — live queries executed against the branch.
- Read-only role/permission checks transcribed from `db/roles.sql` sections 7a–7g (SELECT only, via the `stockroom_owner` connection): **PASS**.

### Verified state on the development branch

- Roles `stockroom_owner` and `stockroom_connector` exist, are login roles, and carry `NOCREATEDB NOCREATEROLE NOBYPASSRLS` (no `BYPASSRLS`, no admin flags); neither is a member of another role.
- Connector grants: SELECT on the five business tables plus `staging.flat_sales`; INSERT only on `orders` and `order_items`; no INSERT/UPDATE/DELETE/TRUNCATE on `mcp_migrations`, the staging 1NF/2NF tables or sequences; schema CREATE denied for the connector.
- Owner grants: full DML plus schema CREATE on the business tables and the migrations ledger; database-level CREATE not needed beyond the schema grants.
- No default ACLs exist for the owner on `public`/`staging`, so no blanket defaults can leak future tables to the connector.

### Live behaviour checks (development branch)

- Fail-closed with no tenant set: **PASS**.
- Cross-tenant read isolation: **PASS** (a company sees only its own rows; another company's rows return 0).
- Cross-tenant write refused by `WITH CHECK`: **PASS**.
- UPDATE/DELETE of another company's rows refused: **PASS**.

### Exact audit result

- **PASS**: typecheck, tests, dependency audit, local DB connection, role attributes and grants, RLS state, fail-closed and cross-tenant behaviour.
- **FAIL**: none in the checks executed in this audit.
- **BLOCKED**: production Hyperdrive not yet created (the Wrangler config still holds the `REPLACE_WITH_YOUR_HYPERDRIVE_ID` placeholder and `npx wrangler hyperdrive list` shows no Hyperdrive configs), which blocks the production deployment of this Worker; production migrations, deployment, Claude/ChatGPT live MCP testing, screenshots, tagging and submission remain manual and need your approval.

### Not tested here

- The production database, production SQL, production migrations and production deploys were not touched.
- The deployed step-06 Worker and its live MCP/OAuth flow were not part of this audit (no deployment exists yet for this Worker).

## Final pre-production readiness audit (this session)

**FINAL STATUS: DEV VERIFICATION COMPLETE — PRODUCTION PENDING.**

### 1. Automated tests and typecheck — CONFIRMED

- `npm run typecheck` (wrangler types && tsc --noEmit): **PASS** — no TypeScript errors.
- `npm test` (vitest): **PASS — 6 test files, 18/18 tests** (confirmed in isolation and in a full re-run). One intermediate re-run showed 2 transient failures in live Neon tests that did not reproduce in isolation or in the immediate re-run; the final confirmed state is green.

### 2. Live dev branch verification — CONFIRMED

- Local DB connection (`DEV_NEON_URL` via the Neon serverless driver, `DEV_NEON_MIGRATIONS_URL` for owner checks) on the development branch: **PASS**.
- Read-only role/permission checks (db/roles.sql sections 7a–7g, SELECT only): **PASS**.

### 3. RLS and tenant isolation — CONFIRMED

- ENABLE + FORCE ROW LEVEL SECURITY on all nine protected tables; single `tenant_isolation` policy per table with `USING` and `WITH CHECK` both `org_id = current_setting('app.tenant_id', true)`; both expressions verified.
- Live behaviour: fail-closed with no tenant **PASS**; cross-tenant read isolation **PASS**; cross-tenant write refused by `WITH CHECK` **PASS**; UPDATE/DELETE refusal **PASS**.

### 4. Production Hyperdrive configuration — REQUIREMENTS CONFIRMED, SETUP BLOCKED

- Required setup: `npx wrangler hyperdrive create learn-mcp-step-06 --connection-string="<step-06 connection string for stockroom_connector, NON-pooled>" --caching-disabled`, then set the returned Hyperdrive ID in `wrangler.jsonc`.
- Runtime already prefers `HYPERDRIVE` when a non-placeholder connection string is present, and falls back to `DEV_NEON_URL` locally.

### 5. Missing production secrets, IDs and configuration — ALL BLOCKERS IDENTIFIED

- **BLOCKER**: Hyperdrive ID not created; `wrangler.jsonc` holds the `REPLACE_WITH_YOUR_HYPERDRIVE_ID` placeholder.
- **BLOCKER**: production branch `step6` still needs `db/roles.sql` run (replace password placeholders) for both `stockroom_owner` and `stockroom_connector`.
- **BLOCKER**: step-06 Worker production secrets not yet set: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `MCP_RESOURCE_URL` (via `wrangler secret put`); D1 database id is known (`learn-mcp-step-04-auth` / `95d44192-3b68-4fcb-89a8-e7e0a07ec155`).

### 6. Migration ordering and rollback — OK / LIMITATION

- Migration order applied by sorted filename: `001_staging → 002_1nf → 003_2nf → 004_3nf → 005_rls` (RLS last), via the `mcp_migrations` ledger with per-statement idempotency.
- **Rollback**: no down migrations exist. Strategy: Neon branch reset/restore (snapshot/restore or branch recreation); no in-place destructive rollback.

### 7. Production database backup requirements — OK (Neon-managed)

- Neon automatic backups/PITR on branch `step6`; no manual backup step in the repo. Verify backup state before go-live.

### 8. Production deployment checklist — CREATED

- [ ] `npx wrangler login`
- [ ] `npx wrangler hyperdrive create learn-mcp-step-06 --connection-string="<step-06 connection string for stockroom_connector, NON-pooled>" --caching-disabled`
- [ ] Set the returned Hyperdrive ID in `wrangler.jsonc`
- [ ] Run `db/roles.sql` on production branch `step6` (both roles, generated passwords)
- [ ] Set Worker secrets: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `MCP_RESOURCE_URL`
- [ ] `npm run db:migrate` (owner) against production branch
- [ ] `npm run db:seed` (owner) against production branch
- [ ] `npx wrangler deploy`
- [ ] Live OAuth + MCP verification (`scripts/oauth-probe.mjs`)
- [ ] Claude/ChatGPT client live tests
- [ ] Screenshots, tag `step-06-done`, push, submit

### Final readiness status

- Code, branch and local verification readiness: **READY** (typecheck, tests, audit PASS).
- Production readiness: **NOT READY** — blocked on Hyperdrive ID, production roles/connection strings, Worker secrets; then deploy and live client verification.

### Exact remaining blockers

1. Create Cloudflare Hyperdrive for `learn-mcp-step-06` (user action; needs `npx wrangler login`).
2. Run `db/roles.sql` on production branch `step6`.
3. Set step-06 Worker production secrets (`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `MCP_RESOURCE_URL`).
4. Approve deploy; run migrations, deploy, live MCP/OAuth tests, Claude/ChatGPT client tests, screenshots, tag/push/submit.

## Manual actions required before live verification

1. **Neon**: create branch `step-06` from your `step-05` branch, then a child branch `step-06-dev` from `step-06`.
2. **Roles**: run `db/roles.sql` in the Neon SQL Editor on **both** branches, after replacing the two password placeholders with passwords you generate. Do not send them to me.
3. **Local env**: write into the gitignored `.dev.vars`:
   ```
   DEV_NEON_URL=<step-06-dev connection string for stockroom_connector>
   DEV_NEON_MIGRATIONS_URL=<step-06-dev connection string for stockroom_owner>
   ```
   The app always uses the connector role; `npm run db:migrate` and `npm run db:seed` use the owner role only. Keep the existing auth variables; never paste secrets in chat.
4. **Cloudflare Hyperdrive**: after `npx wrangler login`, run
   ```
   npx wrangler hyperdrive create learn-mcp-step-06 --connection-string="<step-06 connection string for stockroom_connector, NON-pooled>" --caching-disabled
   ```
   and give me the returned ID (not a secret) for `wrangler.jsonc`.
5. Tell me when these are done; I will then apply migrations to the dev branch and run the live data matrix.

## Not done here

Production migrations, deployment, client testing, screenshots, tagging and pushing remain manual and need your approval. No commits or deploys were made.
