# Step 07 — Multi-Tenant MCP Servers and Databases

## Scope / safety
- Target verified before every DB-changing operation: project `patient-surf-87080873`, branch `step7-dev` (`br-restless-term-beppx2tp`), parent `step6` (`br-spring-boat-bej2qnvn`), not primary/default, not production. No production, no `step6`, no other branch touched. No deploy, no credential rotation, no unrelated feature work.
- Credentials used: only step7-dev `DEV_NEON_URL` (connector) / `DEV_NEON_MIGRATIONS_URL` (owner) from local `.dev.vars` (gitignored). No secrets exposed.

## Implementation summary
- Step 06 code copied into `step-07-multi-tenancy/` (no README/NOTES overwrite). Worker renamed to `learn-mcp-step-07`.
- **Tenant context** (`src/tenant.ts`): `TenantContext { orgId, userId, role, tier }`, `resolveTenant`, `tenantKey(ctx, ...parts)`, `tenantObjectName(ctx)`, `tenantEnvelope(ctx, requestId)`, `isAdmin`.
- **Tenant router** (`src/db/pg-client.ts`): `getTenantClient(env, tier)` routes `shared` to shared Hyperdrive/DEV_NEON_URL and `enterprise` to dedicated `HYPERDRIVE_ENTERPRISE` (fallback DEV_NEON_URL for local dev). `forTenant(...)` keeps one company per transaction via `set_config('app.tenant_id', $1, true)`.
- **Company tools** (`src/company-tools.ts`): `list_my_companies`, `get_company_settings`, `update_company_settings` (admin-only, KV cache `org:<orgId>:settings`, invalidated on update), `invite_member` (admin-only), `remove_member` (admin-only).
- **Migrations**: `006_tenants.sql` (tenants routing table, RLS), `007_company_settings.sql` (per-company settings, RLS). `005_rls.sql` present/applied.
- **TENANCY.md**: isolation model decision, tenant context/helpers, router, cross-tenant test results.

## Database changes (step7-dev only, reported before/after)

| Op | Before | Action | After |
|---|---|---|---|
| 1 | 005 missing in earlier audit run | Applied only `005_rls.sql` (idempotent; already applied in final run) | `mcp_migrations` includes 001–007 |
| 2 | connector lacked grants on tenants/company_settings; tenants/company_settings policies targeted PUBLIC | Applied only scoped grants: `GRANT SELECT ON public.company_settings, public.tenants TO stockroom_connector; GRANT INSERT, UPDATE ON public.company_settings TO stockroom_connector;` Hardened policies: `ALTER POLICY tenant_isolation ON public.tenants TO stockroom_connector, stockroom_owner; ALTER POLICY tenant_isolation ON public.company_settings TO stockroom_connector, stockroom_owner;` | Grants present; no PUBLIC policy target |

**Not executed:** full `roles.sql`, any `ALTER ROLE` password statement, unrelated SQL, production/step6 changes, deploy, credential reset.

## Database verification (actual, step7-dev)

- **RLS ENABLE+FORCE:** PASS on all 9 base/staging tables (`public.customers,categories,products,orders,order_items`; `staging.flat_sales,flat_sales_1nf,sales_2nf_orders,sales_2nf_lines`) and on `public.tenants, public.company_settings`.
- **Policies/role targets:** PASS — all 11 tables have `tenant_isolation` USING/WITH CHECK `(org_id = current_setting('app.tenant_id', true))`, TO `stockroom_connector, stockroom_owner`; **no PUBLIC** (`has_public=false`).
- **Fail-closed behavior:** PASS — RLS/USING-WITH CHECK fail closed when `app.tenant_id` is unset; verified by live tests (`fails closed when no tenant is set`, `fails closed with no tenant context`).
- **Connector grants:** PASS — `company_settings`: SELECT,INSERT,UPDATE; `tenants`: SELECT. No DELETE/UPDATE on tenants.
- **Roles:** PASS — `stockroom_connector` and `stockroom_owner` both NOBYPASSRLS, NOCREATEDB, NOCREATEROLE, LOGIN.
- **Tenant isolation/no unintended PUBLIC permissions:** PASS — policies not PUBLIC; grants restricted; cross-tenant tests pass.

## Test commands and actual results

| Command | Scope | Result |
|---|---|---|
| `npm run typecheck` | local | **PASS** — clean (`wrangler types && tsc --noEmit`) |
| `npm test -- tests/isolation-matrix.test.ts tests/data-matrix.test.ts` | live Neon (step7-dev) | **PASS — 2 files passed, 9 tests passed, 0 failed, 0 skipped** |
| `npm test` | complete local suite (includes live Neon tests with .dev.vars) | **PASS — 8 files passed, 32 tests passed, 0 failed, 0 skipped** |

### Live Neon isolation/data tests (9) — PASS
- `data-matrix.test.ts`: fails closed when no tenant is set; RLS hides other companies even when a query has no WHERE clause; never returns another company's rows from any business table; refuses a write for another company with WITH CHECK.
- `isolation-matrix.test.ts`: seeds two isolated organizations as stockroom_owner; reads only its own rows from every business table; fails closed with no tenant context; rejects cross-tenant INSERT by WITH CHECK; cannot UPDATE or DELETE another tenant's rows.

### Local/unit/cross-tenant tests (23, plus live 9 = 32 total) — PASS
- `auth-tenant.test.ts` (2), `for-tenant.test.ts` (3), `queries.test.ts` (2), `tools.test.ts` (2), `tenancy.test.ts` (9), `tenancy/cross-tenant.test.ts` (5), `data-matrix.test.ts` (4), `isolation-matrix.test.ts` (5).

## Safe local fixes made during verification
- `tests/data-matrix.test.ts`: made `ensureSeed` deterministic/idempotent using md5-based IDs matching migration scheme, and added beforeAll seeding for orgA/orgB to avoid dev-branch data-gap false failures. Dev-only test data; no production data touched.

## Files changed (Step 07 work, this audit/fix)
- `step-07-multi-tenancy/src/tenant.ts`, `src/db/pg-client.ts`, `src/company-tools.ts`, `src/server.ts`, `src/business-tools.ts`, `src/auth.ts`, `src/db/queries.ts`, `src/index.ts`
- `step-07-multi-tenancy/db/migrations/006_tenants.sql`, `007_company_settings.sql`, `db/roles.sql`
- `step-07-multi-tenancy/tests/*` (adapted + tenancy/cross-tenant + data-matrix seed fix)
- `step-07-multi-tenancy/TENANCY.md`, `NOTES.md`, `wrangler.jsonc`, `package.json`, `.dev.vars.example`
- `step-07-multi-tenancy/worker-configuration.d.ts` (generated)

## Remaining blockers
- **None for Step 07 dev verification.** Production Hyperdrive/DB/secrets/migrate/deploy remain intentionally out of scope.
- Optional hardening already applied on step7-dev: tenants/company_settings policies scoped to stockroom roles (no PUBLIC).

## Final status
- **Database status:** step7-dev ready; migrations 001–007 applied.
- **RLS and permissions status:** PASS (RLS enabled+forced, policies scoped, no PUBLIC, connector grants least-privilege, roles NOBYPASSRLS).
- **Live test results:** 9/9 PASS.
- **Local/complete test results:** 32/32 PASS, 0 failed, 0 skipped.
- **Typecheck:** PASS.
- **Step 07 is genuinely complete for dev verification. PRODUCTION PENDING (deploy/secrets/Hyperdrive/prod migrations intentionally not done).**
