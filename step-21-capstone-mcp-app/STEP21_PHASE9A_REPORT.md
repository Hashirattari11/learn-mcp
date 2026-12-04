# STEP21 Phase 9A Report — Isolated Infrastructure Setup & Real Database Verification

Date: 2026-12-04
Status: **PHASE 9A COMPLETE WITH FINDINGS** (real Neon DB verification executed on isolated test project)

## 1) Existing Neon access verification (resumption)
- Neon MCP access: VERIFIED (read-only). Existing unrelated projects not used.

## 2) Isolated test project (user-authorized)
- Created exactly 1 Neon project: `stockroom-step21-test` (aws-us-east-1, PG17, free-tier CU 0.25–0.25, test-only, disposable). No other projects/branches created. No existing projects modified/deleted/reset.

## 3) Database environment used
- Real Neon Postgres (isolated project) via authorized Neon MCP SQL. No secrets exposed.

## 4) PostgreSQL version
- PostgreSQL 17.12 (VERIFIED AGAINST REAL NEON).

## 5) Migration execution results
- 001_base.sql / 002_inventory_3nf.sql / 003_seed_two_companies.sql: applied successfully (VERIFIED AGAINST REAL NEON).

## 6) Actual RLS test results
- RLS enabled+forced and policies present on all 7 tenant tables: PASS.
- With NO-BYPASSRLS role (`stockroom_app_test`): tenant isolation enforced. PASS.
- With `neondb_owner` (BYPASSRLS=true): RLS bypassed. **FINDING: app runtime must not use BYPASSRLS role.**

## 7) Two-organization isolation evidence
- org_acme/org_north read isolation: PASS.
- missing/empty tenant context denied (0 rows): PASS.
- cross-tenant update/delete returned 0 rows: PASS.
- cross-tenant FK insert blocked: PASS.
- data unchanged after blocked attempts: PASS.

## 8) Database role verification
- neondb_owner: rolsuper=false, rolbypassrls=true (NOT least-privilege for runtime).
- stockroom_app_test: rolsuper=false, rolbypassrls=false (least-privilege test role) — PASS.

## 9) Transaction and rollback evidence
- forced rollback left no partial movement: PASS.
- zero quantity / invalid PO status / negative on_hand blocked by DB constraints: PASS.
- generated line_total_cents correct: PASS.

## 10) Concurrency results
- True parallel race test: NOT VERIFIED (sequential MCP tool limitation). DB CHECK prevents negative stock; app service lacks row locking (risk noted).

## 11) Application database integration results
- Code inspection: tenant context transaction-local (`set_config(...,true)`), parameterized SQL.
- Real DB confirms RLS works only with NO-BYPASSRLS role. Hyperdrive/connection must use restricted role.

## 12) Regression test results
- npm run build:widgets: PASS (exit 0)
- npm run typecheck: PASS (exit 0)
- npm test: PASS (exit 0) — 13 files, 72 passed, 1 skipped (post-summary close-timeout warning, not failure)
- npx wrangler deploy --dry-run: PASS (exit 0)
- Real Neon SQL verification: PASS (see DB verification doc)

## 13) Remaining blockers
- App/Hyperdrive runtime role must be configured to NO-BYPASSRLS least-privilege role (operational). 
- True concurrency/race tests not executed.
- Cloudflare staging resources/deploy, real auth/browser/MCP host not done (Phase 9B+).

## Safety confirmation
- Only the authorized isolated test project created. No unrelated projects modified/deleted/reset. No secrets exposed. No paid resources.
