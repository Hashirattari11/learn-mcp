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
