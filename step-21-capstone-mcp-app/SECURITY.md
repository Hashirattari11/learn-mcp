# SECURITY.md — Stockroom Inventory (Step 21)

Date: 2026-12-04
Status: Phase 7 local hardening pass. **Not production-ready without real DB/MCP host/deploy verification.**

## 1) System architecture and trust boundaries

- **Client/UI:** Public landing page + authenticated app pages (`/app/*`) and MCP widgets rendered by hosts. Browser code never connects to Neon and never receives DB credentials.
- **Worker/API boundary:** Cloudflare Worker (`src/index.ts`) serves public pages, Better Auth routes (`/api/auth/*`), authenticated app pages (`/app/*`), authenticated app JSON API (`/api/app/*`), and authenticated MCP endpoint (`/mcp`).
- **Auth boundary:** Better Auth owns session/OAuth. Server resolves session via `auth.api.getSession(...)` for web/app API and `requireMcpAuth` + verified user for MCP.
- **Tenant boundary:** Server resolves tenant/org membership from D1 (`resolveTenant`) using the authenticated user ID only. Org/user IDs from client input are not trusted.
- **Data boundary:** Inventory domain services (`src/inventory-service.ts`) run tenant-scoped DB operations via `forTenant()` / `getTenantClient()`; RLS policies are defined in SQL migrations. MCP tools and web API both call domain services.
- **Untrusted data:** Product names, supplier names/notes, PO notes, search terms, tool outputs, and any business-record text are untrusted data. Tool outputs are wrapped as untrusted-data blocks for model safety.

## 2) Authentication flow

- Browser sign-in: existing Better Auth email/social flow (`/sign-in`, `/api/auth/*`).
- App pages: unauthenticated users redirected to `/sign-in?next=...`.
- App API: unauthenticated requests return 401 JSON.
- MCP: Bearer/OAuth auth required by Better Auth MCP; missing token returns 401 challenge.
- Sign-out: existing Better Auth sign-out endpoint used by UI.

## 3) Organization/tenant resolution

- `resolveTenant(db, userId)` reads membership from D1 `member` table for the authenticated user.
- No org switch tool. No org/user ID accepted as authorization input.
- App API and app pages return 403/no-access state when user has no active membership.

## 4) Roles and permissions

- Staff/member: read inventory; record stock movements (service-enforced).
- Manager/owner/admin: product/supplier/PO mutations (service-enforced by `requireManager()`).
- Destructive/cancel behavior: PO cancel requires server-verified confirmation token (`update_purchase_order`).

## 5) Database access model

- Neon/Postgres for business data. D1 for auth/membership.
- Tenant context set transaction-locally with `set_config('app.tenant_id', $1, true)` in `forTenant()`.
- Migrations define RLS enabled+forced and tenant policies on tenant-owned inventory tables.
- Schema includes tenant ownership columns, FKs/uniques, and constraints for quantities/statuses.

## 6) MCP server and widget communication

- Single MCP server (`createServer`) registers widget resources and inventory tools.
- Widget-backed tools: `show_products`, `show_stock_levels`, `show_reorder_form`, `show_purchase_order`, `inventory_dashboard`.
- Widgets call server tools through MCP Apps host bridge; no direct DB access.
- Read-only intents remain read-only; mutating actions require explicit user action and server-side checks.

## 7) Destructive operations and confirmations

- Purchase order cancellation requires explicit confirmation and server-sealed/verified requestState token bound to org/user/tool/action/args/expiry.
- Widget UI requires confirm dialog before status changes.

## 8) Secrets and environment configuration

- Secrets via Wrangler secrets / env bindings (not committed). `.dev.vars.example` contains placeholders only.
- No secrets logged intentionally; error responses are sanitized.
- `redactSecrets()` exists for log redaction; operational logging remains minimal.

## 9) Threat model

| Threat | Impact | Existing mitigation | Verification | Status | Remaining risk |
|---|---|---|---|---|---|
| Cross-tenant data access | Data leak/modification | Tenant resolved server-side; `forTenant` sets transaction-local tenant; RLS policies in migrations; no client org ID trusted | Code inspection + mocked domain tests + API guard tests | VERIFIED WITH MOCKS / NOT VERIFIED (real RLS execution) | Real Postgres RLS/role bypass not proven |
| Unauthorized mutations | Unauthorized data changes | `requireStaff`/`requireManager` in services; API auth/membership checks | Code inspection + mocked tests (staff create product rejected) | VERIFIED WITH MOCKS | More role-matrix tests needed on real DB |
| Session misuse / unauth access | Protected data exposure | Better Auth session checks; app redirect/401; MCP auth required | Tests for API 401/403, app redirect | VERIFIED LOCALLY | Browser E2E not run |
| Client-supplied org ID tampering | Tenant bypass | No org/user ID accepted by API/tool schemas; tenant from session | Code inspection | VERIFIED LOCALLY | None identified in reviewed paths |
| SQL injection | DB compromise/data leak | Parameterized queries; zod validation; no raw SQL from user | Code inspection | VERIFIED LOCALLY | Real DB pen-test not run |
| Prompt injection via business data | Unsafe actions/data exfil | Untrusted-data wrapping; deterministic intent selector rejects malicious/unsupported/ambiguous; no auto-mutation from selection | Unit tests (25 eval prompts incl. malicious) | VERIFIED LOCALLY | Real MCP host prompt-injection tests not run |
| Forged/replayed confirmation tokens | Unauthorized destructive action | HMAC-sealed token bound to org/user/tool/action/args/expiry; verified server-side | Existing Phase 2 token tests; code inspection | VERIFIED WITH MOCKS | No real host replay test |
| Purchase-order manipulation | Financial/inventory integrity issues | Server-side status transition validation; manager role; totals computed server-side; confirmation for cancel | Mocked service tests | VERIFIED WITH MOCKS | Concurrency/real DB not tested |
| Invalid stock movements | Negative/incorrect stock | Zod validation; movement delta logic; insufficient-stock refusal; transaction-scoped service op | Mocked service tests | VERIFIED WITH MOCKS | Real DB transaction/constraint tests not run |
| Sensitive info leakage | Credential/internal detail exposure | safeToolError/safe JSON errors; no stack traces returned; secrets not intentionally logged | Code inspection + tests for safe errors | VERIFIED LOCALLY | Full log review in deployed runtime not done |

## 10) Residual risks / blockers

- Real PostgreSQL/Neon RLS execution NOT VERIFIED.
- Real MCP host behavior (Claude/ChatGPT) NOT VERIFIED.
- No browser E2E verification.
- No deployed runtime verification.
- No paid infra created; no remote mutation/deploy performed.
- API rate limiting/abuse protections are limited.

## Production readiness verdict

**NOT PRODUCTION READY.** Local hardening and mocked/local checks pass, but real DB RLS execution, real MCP host verification, and deployed runtime verification are still required.

## Phase 8 verification note (2026-12-04)

- Read-only infrastructure discovery completed. No Step 21 Cloudflare Worker/D1/KV/Hyperdrive/queues/workflow resources were provisioned; wrangler config still contains placeholders.
- Real Postgres/Neon RLS runtime verification **NOT VERIFIED/BLOCKED** (no isolated local Postgres/docker/psql and no Step 21 test DB binding/credentials).
- Real auth runtime/browser E2E/real MCP host/staging runtime **NOT VERIFIED/BLOCKED**.
- Local/mocked security regressions re-run: build/typecheck/tests/deploy dry-run passed (see Phase 8 report). No new security fixes were made in Phase 8.

## Phase 9A verification note (2026-12-04)

- Infra recheck: no Docker/psql/local Postgres, no TEST_DATABASE_URL/DATABASE_URL, no Step 21 Cloudflare Worker/D1/KV/Hyperdrive/queues/workflow. No isolated Neon test DB available.
- Real PostgreSQL RLS/tenant-isolation/transaction-rollback/concurrency/role verification: **BLOCKED / NOT VERIFIED** (no real DB).
- Added gated harness 	ests/integration/real-db.integration.mjs (manual; refuses prod-looking URL; temp schema; skips when env missing). Not executed against real DB.
- No DB/runtime/security code changes required by this pass; no new vulnerabilities fixed.

## Phase 9A resumption note (2026-12-04)

- Neon MCP access verified (read-only). No isolated Step 21 test project/branch found; unrelated existing Neon projects were not used/modified.
- No TEST_DATABASE_URL configured; no real DB connected. Real PostgreSQL RLS/role/transaction/concurrency verification remains BLOCKED.
- No secrets exposed; no resources created/deleted/reset.

## Phase 9A real Neon verification note (2026-12-04)

- Real Neon Postgres (isolated test project, PG17) used. Migrations 001-003 applied.
- RLS enabled+forced and tenant policies verified on all tenant tables.
- **CRITICAL FINDING:** 
eondb_owner has olbypassrls=true; under this role RLS was bypassed. A least-privilege role (olbypassrls=false) enforced isolation correctly.
- Action required: app runtime/Hyperdrive DB connection must use a NO-BYPASSRLS least-privilege role; never use owner/superuser/BYPASSRLS role for tenant-scoped app queries.
- Verified (real Neon, NO-BYPASSRLS role): org_acme/org_north isolation, missing-context denial, cross-tenant update/delete no-op, cross-tenant FK blocked, rollback no partial write, CHECK constraints (zero qty/invalid status/negative stock), generated line totals.
- Not verified: true parallel concurrency races, deployed runtime role wiring, staging/browser/MCP host.

## Phase 9B note (2026-12-04)
- Added runtime guard: REQUIRE_SAFE_DB_ROLE=true rejects DB roles with rolsuper/rolbypassrls (code). Live Hyperdrive role wiring still unverified.
- Fixed stock movement race: row lock + atomic insufficient-stock check + atomic update in transaction.
- True parallel concurrency still NOT VERIFIED.

## Final verification note (2026-12-04)
- Independent checks: real Neon PG17.12 isolated project confirmed RLS enabled/forced and tenant isolation under NO-BYPASSRLS role; neondb_owner remains BYPASSRLS=true (runtime risk if used).
- Local security/tests/build/typecheck/dry-run passed; no live runtime/browser/MCP host pen-test performed.
- No secrets exposed. No fixes applied during final verification.
