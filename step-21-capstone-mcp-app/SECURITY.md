# SECURITY.md - Stockroom Inventory (Step 21)

Date: 2026-12-06
Status: **staging-deployed and tenant-isolation tested**; Claude/ChatGPT host behavior and Stripe flows remain unverified.

## 1. Architecture and trust boundaries

- **Client/UI:** public landing page, authenticated app pages (`/app/*`) and MCP Apps widgets rendered inside the host. Browser code never connects to Neon and never receives DB credentials.
- **Worker/API boundary:** Cloudflare Worker (`src/index.ts`) serves public pages, Better Auth routes (`/api/auth/*`), app JSON API (`/api/app/*`), app pages and the authenticated MCP endpoint (`/mcp`).
- **Auth boundary:** Better Auth owns sessions and OAuth. Web requests use `auth.api.getSession()`. MCP requests use `requireMcpAuth` with audience and scope checks.
- **Tenant boundary:** the organization is resolved server-side from the authenticated user's membership (`src/tenant.ts`). No tool or route accepts an org/user ID as authorization input.
- **Data boundary:** domain services run tenant-scoped SQL through `getTenantClient()` + `forTenant()`; Postgres RLS policies are the final enforcement.
- **Untrusted data:** product/supplier/PO notes, search terms and tool output are untrusted data, wrapped for the model.

## 2. Authentication

- Email/password sign-up and sign-in via Better Auth (live on staging).
- Session cookie for the app; Bearer/OAuth for MCP.
- App pages redirect unauthenticated users to `/sign-in?next=...`; app API returns 401 JSON.
- Sign-out through Better Auth; UI clears to `/sign-in`.
- On first sign-up, Better Auth's organization hook creates the user's organization and an admin membership. Live-verified on staging (user + organization + member rows in Neon).
- The earlier "No authorized workspace" bug was a Postgres alias case bug in `resolveTenant` (`orgId` vs `orgid`); fixed and live-verified (dashboard 200, no access-denied page).

## 3. Roles and permissions

- Roles come from Better Auth organization membership (`member.role`), re-read on every request.
- `requireStaff` (member/staff/manager/admin) gates tenant reads and stock movements.
- `requireManager` (manager/owner/admin) gates product/supplier/purchase-order mutations and plan changes.
- Removal/demotion takes effect on the next call because membership is re-read, not cached in the token.

## 4. Database access model

- Neon Postgres `stockroom-step21-test`, branch `br-withered-dawn-bcdplxu9` (PG17).
- Runtime role: `stockroom_app_test` - live catalog check: `rolsuper=false`, `rolbypassrls=false`.
- `neondb_owner` has `rolbypassrls=true` and is used only for migrations/DDL, never at runtime.
- Tenant context: `SELECT set_config('app.tenant_id', $1, true)` inside a real transaction on one connection (Neon serverless Pool), so it cannot leak across requests.
- `REQUIRE_SAFE_DB_ROLE=true` in staging makes the app refuse a superuser/BYPASSRLS runtime role.
- RLS enabled **and forced** on all tenant tables: products, suppliers, stock, movements, purchase orders/items, customers, sales orders/items, company settings, company billing, checkout sessions, payment sessions, Stripe events, billing audit (verified in `pg_class`).
- Better Auth tables (`user`, `session`, `account`, `organization`, `member`, ...) are managed by Better Auth and are not RLS-protected; access to them is gated by Better Auth session/OAuth verification and server-side membership checks.

## 5. MCP and widget security

- MCP endpoint requires a valid Bearer token with the configured resource audience and `mcp:read` scope; unauthenticated POST returns 401 (live-verified).
- Tool input is validated with Zod schemas; tenant context comes from the verified token, not tool arguments.
- Widget-backed tools are read-only; mutations are separate tools with role checks.
- Tool output with business text is wrapped as untrusted data.
- Tool annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) are set per tool.

## 6. Destructive actions

- Purchase-order cancellation requires a sealed `requestState` token bound to org, user, tool, action, arguments and expiry (HMAC).
- Bulk import and plan changes follow the same input-required pattern.
- Widget UI uses confirm dialogs before status changes.

## 7. Payments and billing security

- Price, plan and amount are chosen server-side from Worker secrets/DB; client-submitted prices are never trusted.
- Stripe webhook signatures are verified (HMAC-SHA256, timestamp tolerance) before any state change; unsigned bodies are rejected (live-tested with a temporary secret, removed afterwards).
- Webhook events are deduplicated in `stripe_events`; older out-of-order events are ignored.
- The organization for a webhook is resolved from stored Stripe IDs via narrow `SECURITY DEFINER` functions, never from event metadata.
- A checkout success redirect never grants a plan: the effective plan requires an active/trialing subscription mirrored from verified webhooks.
- Sales-order payments are marked paid only when the verified session's amount and currency match the DB record.
- Stripe secret keys are Worker secrets only; none are in source or frontend.

## 8. Secrets

- Worker secrets (staging): `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `MCP_RESOURCE_URL`, `REQUIRE_SAFE_DB_ROLE`, `DEV_NEON_URL`.
- `.dev.vars` is gitignored; `.dev.vars.example` has placeholders only.
- No secret is printed in this document or committed.
- A Neon connection string was exposed in local command output during an earlier session; the runtime password should be rotated by the owner before final handover.

## 9. Threat model

| Threat | Impact | Mitigation | Verification | Status | Residual risk |
|---|---|---|---|---|---|
| Cross-tenant read | Data leak | Tenant from session, RLS forced, NO-BYPASSRLS role | Live staging: org B GET org A product -> 404; list empty; real DB role check | **PASS - REAL** | MCP-host path not tested |
| Cross-tenant write/delete | Data loss | Same + service checks | Live staging: PATCH/DELETE -> 404; cross-tenant sales item -> 404 | **PASS - REAL** | - |
| Client-supplied org/user ID | Tenant bypass | No org/user ID in tool/API schemas | Code audit + tests | **PASS - REAL** | - |
| Unauthenticated access | Exposure | Session checks, 401/302 | Live: dashboard 302, API 401, MCP 401 | **PASS - REAL** | - |
| Role escalation (staff -> manager action) | Unauthorized change | `requireManager` from membership re-read | Unit/integration tests | **PASS - LOCAL** | No live staff account test |
| SQL injection | DB compromise | Parameterized queries, Zod | Code audit + tests | **PASS - LOCAL** | No external pen test |
| Prompt injection via supplier/PO notes | Unsafe action | Untrusted data wrapping, selector rejects, no auto-mutation | 25-prompt local eval (2 malicious cases) | **PASS - LOCAL** | Real host not tested |
| Forged/replayed confirmation token | Unauthorized destructive action | HMAC sealed, bound to org/user/tool/args/expiry | Tests | **PASS - LOCAL** | Host replay not tested |
| Webhook forgery | Billing fraud | Signature verification, dedupe, server-side mapping | Live: unsigned 400; signed processed; duplicate ignored | **PASS - REAL** | Real Stripe events not tested |
| Amount tampering in payments | Underpayment | Amount from DB; webhook amount/currency match | Tests | **PASS - LOCAL** | Stripe not configured |
| Checkout redirect grants plan | Free paid access | Effective plan requires active subscription from webhook | Code + tests + live no-grant check | **PASS - REAL** | - |
| Secret leakage | Account compromise | Secrets in Wrangler only, redaction, no logs | Code audit | **PASS - LOCAL** | One earlier local exposure; rotate |
| Auth DB exposure | Account takeover | Better Auth-managed tables, session verification, least privilege business role | Code audit | **PARTIAL** | Auth tables not RLS |

## 10. Residual risks / blockers

- Claude/ChatGPT host integration (OAuth connection, tool calls, widgets) not verified in this environment.
- Stripe checkout/portal not verified against the Stripe API (no key).
- No external penetration test; no browser E2E suite.
- Auth tables are not RLS-protected (Better Auth requirement).
- Neon runtime password rotation recommended after the earlier local exposure.

## Verdict

**Staging-verified for authentication and tenant isolation, with real RLS and a NO-BYPASSRLS runtime role.** Not yet verified for MCP host behavior or Stripe checkout. Not production-deployed.
