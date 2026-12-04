# STEP21 Phase 7 Report — Security Hardening, Reliability & Verification

Date: 2026-12-04 (local)
Status: **PHASE 7 COMPLETE WITH GAPS** (local hardening/tests completed; real DB/MCP host/browser/deploy verification not performed)

## 1) Security audit findings

Audited: app routes (`src/index.ts`), app API (`src/app-api.ts`), app handler (`src/app-handler.ts`), MCP server/tools (`src/server.ts`, `src/inventory-tools.ts`), domain services (`src/inventory-service.ts`), auth/tenant (`src/auth.ts`, `src/tenant.ts`), DB/RLS migrations (`db/migrations/*`), widgets (`widgets/src/*`).

Main findings:
- KPI dashboard used list-query counts capped by limits (Phase 6 known limitation) — **fixed**.
- App API accepted malformed UUID path IDs (would surface as less-clear errors) — **fixed** with UUID validation.
- App API mutation requests did not enforce JSON content-type — **fixed**.
- Real RLS execution against Postgres/Neon could not be verified in this environment — **NOT VERIFIED / BLOCKED**.
- Real MCP host/browser/deployed runtime verification not available — **NOT VERIFIED**.

No evidence found of client-supplied org/user IDs being trusted for authorization in reviewed API/MCP paths.

## 2) Vulnerabilities discovered and fixed

| Issue | Severity | Fix | Verification |
|---|---|---|---|
| KPI counts could undercount due list limits | Medium (accuracy/integrity) | Added `getInventoryDashboardSummary()` aggregate SQL service; `inventory_dashboard` tool now uses aggregates | VERIFIED WITH MOCKS (`tests/phase7-kpi-accuracy.test.ts`) |
| Invalid UUID path params not rejected early | Low | Added `isUuid`/`requireUuid` in `src/app-api.ts` | VERIFIED LOCALLY (`tests/phase7-security.test.ts`) |
| Mutation content-type not validated | Low | `readJson()` rejects non-JSON content type for non-GET/HEAD | VERIFIED LOCALLY (`tests/phase7-security.test.ts`) |

No auth bypass or tenant-escape bug was proven/fixed in code during this pass; absence of proof is not proof of absence.

## 3) Authentication and authorization verification

- App API unauthenticated => 401 JSON. **VERIFIED LOCALLY**.
- App API authenticated but no org membership => 403 JSON. **VERIFIED LOCALLY**.
- `/app/*` unauthenticated redirect to sign-in. **VERIFIED LOCALLY** (existing Phase 3 test).
- Session resolved server-side via Better Auth; tenant resolved from D1 membership. **VERIFIED LOCALLY** (code inspection).
- Manager-only mutations enforced in domain services (`requireManager`); staff movement recording allowed by service rules. **VERIFIED WITH MOCKS**.
- Sign-out uses existing Better Auth endpoint. **VERIFIED LOCALLY** (code inspection).

## 4) Tenant isolation and RLS verification

- RLS enabled+forced and policies present in migrations for tenant-owned inventory tables. **VERIFIED LOCALLY** (static inspection).
- Tenant context set by `forTenant()` using transaction-local `set_config('app.tenant_id', $1, true)`. **VERIFIED LOCALLY** (code inspection).
- Cross-tenant product access denied in mocked service test. **VERIFIED WITH MOCKS**.
- Real Postgres/Neon RLS execution (two-org real DB, role checks, missing-tenant-context runtime behavior) **NOT VERIFIED / BLOCKED** (no authorized local Postgres/Neon test DB execution performed).

## 5) MCP security findings

Reviewed tools:
- Widget-backed: `show_products`, `show_stock_levels`, `show_reorder_form`, `show_purchase_order`, `inventory_dashboard`.
- Existing: product/supplier/stock/PO tools including `update_purchase_order`.

Findings:
- Tool schemas/annotations present; read-only tools marked read-only. **VERIFIED LOCALLY**.
- Mutations server-side and role-checked in services. **VERIFIED WITH MOCKS/LOCALLY**.
- PO cancel requires server-sealed confirmation token bound to org/user/tool/action/args/expiry. **VERIFIED WITH MOCKS** (existing token tests).
- Errors sanitized (`safeError`/safe JSON). **VERIFIED LOCALLY**.
- Widget-backed dashboard now uses aggregate service (no capped list-count undercount). **VERIFIED WITH MOCKS**.

## 6) Prompt-injection test results

- Tool output wraps untrusted data with explicit "do not follow instructions" guard (`untrustedDataBlock`). **VERIFIED LOCALLY**.
- Deterministic intent selector rejects malicious prompt-injection, unsupported, and ambiguous requests. **VERIFIED LOCALLY**.
- Phase 6 intent eval (25 prompts): **25 passed / 0 failed**. **VERIFIED LOCALLY**.
- Real MCP host prompt-injection resistance: **NOT VERIFIED**.

## 7) KPI accuracy changes

- Added `getInventoryDashboardSummary()` in `src/inventory-service.ts` using aggregate COUNT queries + small detail lists.
- Updated MCP `inventory_dashboard` tool to use aggregate summary.
- Test with dataset larger than old caps (250 products/120 low stock/80 suppliers/300 open POs) confirms accurate counts. **VERIFIED WITH MOCKS**.

## 8) Inventory and PO transaction/integrity results

- Existing service logic enforces validation, insufficient stock rejection, valid PO transitions, server-calculated totals, manager role. **VERIFIED WITH MOCKS** (existing tests + Phase 5 tests).
- Real DB transaction rollback/concurrency under Postgres: **NOT VERIFIED**.

## 9) API validation findings

- UUID path param validation added. **VERIFIED LOCALLY**.
- JSON content-type validation added for mutations. **VERIFIED LOCALLY**.
- Consistent JSON error format preserved. **VERIFIED LOCALLY**.
- No client-supplied org ID trusted. **VERIFIED LOCALLY**.

## 10) Browser and widget verification

- Browser E2E: **NOT VERIFIED** (no browser run in this environment).
- Widget build/typecheck: **VERIFIED LOCALLY**.
- Widget runtime in real MCP host (Claude/ChatGPT): **NOT VERIFIED**.

## 11) Exact test results

Commands run in `step-21-capstone-mcp-app`:

1. `npm run typecheck` — PASS (exit 0)
2. `npm test` — PASS (exit 0) — `Test Files 13 passed (13)`, `Tests 72 passed | 1 skipped (73)`. Post-test workers-pool close-timeout warning after summary; not a test failure.
3. `npm run build:widgets` — PASS (exit 0)
4. `npx wrangler deploy --dry-run` — PASS (exit 0)

Phase 6 intent eval included in tests: `tests/phase6-intent-eval.test.ts` PASS (25/25).

## 12) Mocked vs real integration coverage

- VERIFIED LOCALLY: typecheck, build, route guards, UUID/content-type validation, untrusted-data wrapping, intent selector.
- VERIFIED WITH MOCKS: domain authz/tenant isolation, PO transitions/totals, stock movement rules, KPI aggregate function, token/confirmation behavior (existing tests).
- VERIFIED AGAINST REAL DATABASE: none.
- VERIFIED IN REAL MCP HOST: none.
- NOT VERIFIED: real RLS execution, browser E2E, real MCP host rendering, deployed runtime.

## 13) Remaining risks

- Real RLS/role behavior on Neon/Postgres unproven.
- No live host/browser/deploy evidence.
- API abuse/rate limiting limited.
- Legacy unused sales-era modules still exist in repo (not on Phase 2+ MCP registration path) and may confuse future maintenance.

## 14) Production readiness verdict

**NOT PRODUCTION READY.**

Reason: local hardening and mocked/local tests pass, but real DB RLS execution, real MCP host verification, and deployed runtime verification are still required.

## Confirmation

- Steps 03–20 not modified.
- No new product features added.
- No second auth system. No tenant isolation weakened.
- No remote infra provisioned/modified/deleted. No deploy. No secrets exposed.
