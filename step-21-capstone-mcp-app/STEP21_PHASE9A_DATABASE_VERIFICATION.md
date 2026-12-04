# STEP21 Phase 9A Database Verification

Date: 2026-12-04
Environment: REAL NEON Postgres (isolated test project `stockroom-step21-test`, aws-us-east-1, PG 17). Verified via Neon MCP SQL (authorized). No secrets exposed.

## PostgreSQL version
- VERIFIED AGAINST REAL NEON: PostgreSQL 17.12 (aarch64-unknown-linux-gnu) on isolated test project.

## Migrations
- 001_base.sql: APPLIED (real) — PASS
- 002_inventory_3nf.sql: APPLIED (real) — PASS
- 003_seed_two_companies.sql: APPLIED (real, seed rows inserted) — PASS

## RLS / policy verification (real)
- RLS enabled+forced on all 7 tenant tables: company_settings, suppliers, products, inventory_stock, stock_movements, purchase_orders, purchase_order_items — PASS.
- Tenant isolation policies present (ALL, USING/WITH CHECK current_setting('app.tenant_id', true)) — PASS.

## Role / privilege verification (real) — IMPORTANT FINDING
- `neondb_owner` (default Neon owner role): rolsuper=false, **rolbypassrls=true**. As this role, RLS was bypassed (saw all org rows / missing context returned rows). **NOT SECURE FOR APP RUNTIME.**
- Created least-privilege test role `stockroom_app_test` (read_write, no superuser, **rolbypassrls=false**). With this role RLS enforced correctly.
- Conclusion: RLS policies are correct; **app must connect with a NO-BYPASSRLS least-privilege role**. Using neondb_owner in production would bypass tenant isolation.

## Two-organization isolation (real, role=stockroom_app_test, transaction-local set_config)
- org_acme sees only org_acme products/suppliers/POs: PASS
- org_north sees only org_north products: PASS
- missing/empty tenant context returns 0 rows for products/suppliers/movements/POs: PASS
- no-tenant transaction returns no rows: PASS
- cross-tenant UPDATE affected 0 rows: PASS
- cross-tenant DELETE affected 0 rows: PASS
- cross-tenant FK insert (org_acme referencing org_north supplier) blocked by FK: PASS
- target org data unchanged after blocked attempts: PASS

## Transaction / rollback (real)
- Forced rollback (exception mid-transaction) left no partial stock_movement insert (count before=2, after=2): PASS
- zero-quantity movement blocked by CHECK: PASS
- invalid PO status blocked by CHECK: PASS
- negative on_hand update blocked by CHECK: PASS
- generated line_total_cents correct (450*50=22500 etc.): PASS

## Concurrency
- True parallel concurrency not executed via sequential MCP SQL tool (LIMITATION). DB CHECK constraints prevent negative stock; app service has no SELECT FOR UPDATE/locking (noted risk). NOT VERIFIED for race conditions.

## Classification
- VERIFIED AGAINST REAL NEON: migration apply, RLS enabled/forced, policies, tenant isolation (with NO-BYPASSRLS role), missing-context denial, cross-tenant write/FK denial, rollback/no partial write, DB constraints, generated totals.
- VERIFIED LOCALLY: code inspection.
- NOT VERIFIED: true concurrency races, app-runtime Hyperdrive role wiring, deployed runtime.
- BLOCKED: none for DB execution; Cloudflare staging/deploy remains blocked.
