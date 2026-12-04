# STEP21 Option 2 — D1 to Neon Postgres Migration Plan (FOR APPROVAL ONLY)

Status: **NOT AUTHORIZED / NOT STARTED**. Prepared because Option 1 (free D1 slot/limit increase without paid upgrade) is not achievable by this agent.

## Why Option 2 is needed
- CF account is at D1 free-tier limit (10 DBs). Existing D1 DBs belong to Steps 03-20 and must not be touched.
- Step 21 requires D1 today for Better Auth + tenant/role resolution.
- Owner wants a real staging URL.

## Goal
Move Step 21 auth/tenant storage from D1 to Neon Postgres (isolated `stockroom-step21-test`) so staging can deploy without D1, while preserving Better Auth, org/role model, tenant isolation, and security.

## Affected code paths (must all be migrated)
1. `src/auth.ts` — Better Auth DB adapter (`database: env.DB` D1) and `databaseHooks.user.create.after` uses `env.DB.batch/prepare`.
2. `src/tenant.ts` — `resolveTenant` uses D1 `prepare/bind/first`.
3. `src/app-handler.ts` — `getWorkspaceName` + tenant resolution uses D1.
4. `src/app-api.ts` — tenant resolution uses D1.
5. `src/index.ts` — tenant resolution uses D1.
6. `src/company-tools.ts` — member/company queries use D1.
7. `src/tasks.ts` — member role checks use D1.
8. `src/workflows.ts` / `workflow-tools.ts` — member role checks use D1.
9. `src/queue-consumer.ts` — membership role uses D1.
10. `src/events-tools.ts` — DB presence/queries.
11. `src/billing.ts` — D1 type usage.
12. `src/db/pg-client.ts` — DbEnv includes D1 type.
13. `wrangler.jsonc` — D1 bindings default/staging; remove/replace safely.
14. Tests referencing D1 mocks/bindings.

## Migration design (proposed)
- Use Better Auth with Postgres/pg-compatible adapter against Neon (Hyperdrive/pg pool) instead of D1.
- Create Better Auth schema in Neon (isolated DB) via Better Auth migration/SQL; keep business tables and RLS intact.
- Replace D1 `prepare/batch` queries with parameterized SQL via a small shared query helper on Postgres.
- Keep tenant resolution server-side; membership/organization tables become Postgres tables managed by Better Auth schema.
- Ensure auth tables do NOT weaken business-table RLS; use separate schema/roles where appropriate.
- Keep `stockroom_app_test` NO-BYPASSRLS for app runtime. Migration/admin uses separate privileged role only for migration step.

## Security constraints
- No `neondb_owner` runtime use.
- Preserve RLS on business tables.
- Parameterized SQL only.
- No secrets in code/logs.
- Transaction-local tenant context unchanged.

## Step-by-step execution plan (if authorized)
1. **Audit Better Auth Postgres support/version** used in repo; choose supported adapter (`pg`/`postgres`/kysely/drizzle as appropriate for Workers).
2. **Add Postgres auth DB client** compatible with Workers (Hyperdrive/pg or neon-http) and confirm Better Auth adapter compatibility.
3. **Generate/apply Better Auth SQL schema** to isolated Neon DB (separate migration file, e.g. `004_better_auth.sql`) after inspecting current schema.
4. **Refactor `auth.ts`** to Postgres adapter; keep plugins/config same.
5. **Refactor all D1 call sites** to shared Postgres query helper (parameterized).
6. **Update env types/bindings** (`wrangler.jsonc`, `worker-configuration.d.ts`, DbEnv).
7. **Update tests** (D1 mocks -> SQL/pg mocks) and add migration/auth smoke tests.
8. **Run typecheck/build/tests** with full captured output.
9. **Provision Step 21 Hyperdrive** (isolated) using NO-BYPASSRLS role; configure secrets.
10. **Deploy staging** (no D1 binding), run real smoke tests, return URL.

## Risks
- Better Auth adapter compatibility on Workers runtime.
- Auth schema differences (D1 vs Postgres).
- Missing/incorrect migration for org/member/session tables.
- Session cookie/origin config regressions.
- Large refactor touching auth/tenant paths.

## Rollback
- Keep D1 code path in git history only; do not delete unrelated D1 DBs.
- New SQL migration additive; if fails, fix forward on isolated test DB.

## Estimate
Medium-large refactor (10-15 files + tests), requires careful verification.

## Approval gate
Do **NOT** begin without explicit owner authorization: "Authorize Option 2".
