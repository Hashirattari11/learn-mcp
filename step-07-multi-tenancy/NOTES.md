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
- **None for Step 07 dev verification.** Production deployment was executed in a later authorized phase (see below).
- Optional/future: enterprise `HYPERDRIVE_ENTERPRISE` binding (not configured; no enterprise tenant), seed production demo data if needed, Claude Desktop/ChatGPT live connection screenshots, submission form.

## Production deployment (authorized, Step 07 resources only)
- **Worker:** `learn-mcp-step-07` (workers.dev)
- **URL:** `https://learn-mcp-step-07.hashirattari73.workers.dev`
- **MCP endpoint:** `https://learn-mcp-step-07.hashirattari73.workers.dev/mcp`
- **Deployed version ID:** `20cc6ec4-88a9-4d9e-931a-5241e2247f2e` (created 2026-12-01T07:35:02.309Z, source: version_upload; confirmed via `wrangler versions view` and latest deployment)
- **Bindings/secrets (confirmed):** KV `26850e96b6044b87b0d5117ba24d7eda`, D1 `95d44192-3b68-4fcb-89a8-e7e0a07ec155`, Hyperdrive `8f514b1831124295b2b38b1f0771bd3b` (caching disabled); secrets `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `MCP_RESOURCE_URL` present.
- **Neon:** step7 branch `br-cool-dust-be0ohyzk` (from step6, not primary/default), backup `br-wild-sun-bexkr98i`; migrations 001–007 applied; RLS ENABLE+FORCE on 11 tables; policies scoped to `stockroom_connector, stockroom_owner` (no PUBLIC); roles NOBYPASSRLS.
- **D1:** Better Auth tables (15) applied to `learn-mcp-step-04-auth`.

## Production endpoint verification (read-only, 2026-12-01)

| Check | Method | Actual result | Expected | Verdict |
|---|---|---:|---|---|
| MCP endpoint (browser-style GET) | `GET /mcp` | **405 Method Not Allowed**, `Allow: POST`, empty body | 405 / POST-only | **PASS (expected)** |
| Unauthenticated MCP initialize | `POST /mcp` with JSON-RPC `initialize` | **401 Unauthorized** | 401 | **PASS** |
| Auth challenge | `WWW-Authenticate` on 401 | `Bearer resource_metadata="https://learn-mcp-step-07.hashirattari73.workers.dev/.well-known/oauth-protected-resource/mcp", scope="openid profile offline_access mcp:read"` | valid Bearer challenge | **PASS** |
| OAuth protected resource | `GET /.well-known/oauth-protected-resource` | **200** | 200 | **PASS** |
| OAuth protected resource (MCP) | `GET /.well-known/oauth-protected-resource/mcp` | **200** | 200 | **PASS** |
| OAuth authorization server | `GET /api/auth/.well-known/oauth-authorization-server` | **200** | 200 | **PASS** |
| OpenID configuration | `GET /api/auth/.well-known/openid-configuration` | **200** | 200 | **PASS** |

**Wrangler tail inspection (read-only):** Inspected captured `wrangler tail learn-mcp-step-07` output. Observed tail keep-alive reconnect warnings (`Tail connection lost... keep-alive ping within 10000ms`) — recorded as a **monitoring/connection issue**, not a Worker exception. Captured request event: `GET /mcp`, `scriptName: learn-mcp-step-07`, `scriptVersion.id: 20cc6ec4-88a9-4d9e-931a-5241e2247f2e`, `outcome: ok`, `exceptions: []`, `logs: []`, `diagnosticsChannelEvents: []`. **No Worker exceptions or unexpected application errors observed in captured events.** Log verification is limited to captured tail output; no full long-running tail session was maintained.

## Homepage (additive, no MCP/auth/DB behavior changes)
- **Route:** `GET /` returns a public homepage (HTTP 200, `text/html; charset=utf-8`).
- **Implementation:** `src/homepage.ts` (static, factual content based on existing Step 07 implementation) + `src/index.ts` route wired to `homepageHtml()`. No changes to `/mcp`, `/api/auth/*`, `/.well-known/*`, `/sign-in`, `/consent`, OAuth, DB, RLS, secrets, or Cloudflare resource IDs.
- **Content (source-of-truth only):** Step 07 name/description, multi-tenant MCP explanation, company data isolation (tenant context from verified token, RLS `org_id = current_setting('app.tenant_id', true)`, no org/user tool inputs), existing OAuth authentication, company settings (KV cache `org:<orgId>:settings`), member invite/remove, admin-only permissions, all 11 actual registered MCP tool names, actual deployed MCP endpoint, production deployment status.
- **UI:** clean responsive layout, copy-MCP-endpoint button, no dashboard/login/pricing/unrelated sections.

## Production fix — MCP CORS/preflight (ChatGPT connector compatibility)
- **Issue reported:** ChatGPT "Authorization with my server failed..." (ofid_826e06e97da95a53) when connecting to Step 07 MCP endpoint.
- **Diagnosis (read-only):** `OPTIONS /mcp` returned **405** with no CORS headers; `POST /mcp` 401 lacked `Access-Control-Allow-Origin`. Browser-based MCP connectors (ChatGPT) require preflight/CORS.
- **Fix (minimal, MCP path only):** added `OPTIONS /mcp` → **204** with CORS headers; added CORS headers (`Access-Control-Allow-Origin: *`, allow methods/headers, expose `WWW-Authenticate`/MCP session headers) to all `/mcp` responses (401/405/success). No auth, DB, tool, or secret changes.
- **Verified (version 0571a802-a117-4976-8e76-90714efded6c):** OPTIONS 204 + CORS; unauth POST 401 + `WWW-Authenticate` + CORS; GET 405 + CORS; OAuth discovery 200; authenticated `tools/list` 200 with same 11 tools. Typecheck PASS; tests 32/32 PASS.

## Production fix — OAuth consent oauth_query extraction (Claude connector)
- **Issue reported:** Claude connect to Step 07 failed with repeated `POST /api/auth/oauth2/consent` 400.
- **Root cause:** Custom sign-in/consent pages read `oauth_query` from `?oauth_query=` URL param, but Better Auth OAuth provider uses signed URL params (`sig`, `ba_param`, ...). Pages sent empty/invalid `oauth_query`, so sign-in did not continue OAuth flow and consent was rejected.
- **Fix (minimal, auth UI pages only):** added `buildOAuthQuery(location.search)` to extract signed oauth query (compatible with `@better-auth/oauth-provider` client behavior) in both sign-in and consent pages; no auth/DB/tool/secret changes.
- **Verified (version 082fe216-6858-4ea2-9bca-99f7792b27ea):** browser-like authorize 302 -> sign-in signed params -> signup with oauth_query -> consent 200 redirect -> token 200 -> `tools/list` 200 with 11 tools. Typecheck PASS; tests 32/32 PASS.

## Post-homepage verification (production, version ebed86f7-3ad4-415f-9e70-90c9c7c79b39)

| Check | Actual result | Verdict |
|---|---|---|
| `GET /` | **200**, HTML contains Step 07 title, tool names, endpoint, copy button | PASS |
| `GET /mcp` | **405**, `Allow: POST` | PASS (expected, unchanged) |
| Unauth `POST /mcp` initialize | **401**, body includes `missing authorization header` | PASS (unchanged) |
| `GET /.well-known/oauth-protected-resource` | **200** | PASS |
| `GET /.well-known/oauth-protected-resource/mcp` | **200** | PASS |
| `GET /api/auth/.well-known/oauth-authorization-server` | **200** | PASS |
| `GET /api/auth/.well-known/openid-configuration` | **200** | PASS |
| Authenticated `tools/list` (OAuth flow) | **200**, 11 tools: `describe_schema, answer_business_question, compare_designs, list_orders, get_sales_summary, create_order, list_my_companies, get_company_settings, update_company_settings, invite_member, remove_member` | PASS |
| `npm run typecheck` | PASS | PASS |
| `npm test` | 8 files passed, 32 tests passed, 0 failed | PASS |

## Final status
- **Database status:** step7-dev ready (001–007); step7 production branch ready (001–007), backup created.
- **RLS and permissions status:** PASS (RLS enabled+forced, policies scoped, no PUBLIC, connector grants least-privilege, roles NOBYPASSRLS).
- **Live test results:** 9/9 PASS (step7-dev).
- **Local/complete test results:** 32/32 PASS, 0 failed, 0 skipped.
- **Typecheck:** PASS.
- **Production deployment:** PASS (Worker deployed, bindings/secrets configured, OAuth/MCP smoke checks pass).
- **Production endpoint verification:** PASS (GET 405 expected; unauth POST 401; OAuth discovery 200; tools/list returns same 11 tools).
- **Homepage:** PASS (`GET /` 200, factual Step 07 content, copy endpoint button, no MCP/auth/DB behavior changes).
- **Live homepage:** `https://learn-mcp-step-07.hashirattari73.workers.dev/`
- **Live MCP endpoint:** `https://learn-mcp-step-07.hashirattari73.workers.dev/mcp`
- **Deployed version:** `082fe216-6858-4ea2-9bca-99f7792b27ea` (includes MCP CORS/preflight fix + OAuth consent oauth_query fix)
- **Step 07 is complete for dev + production deployment verification, with manual client-connection/screenshots/submission tasks remaining.**
