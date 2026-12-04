# STEP21 Final Database and RLS Report

## Environment
- Isolated Neon test project: `stockroom-step21-test` (authorized). Real SQL via Neon MCP.
- PostgreSQL 17.12. PASS — REAL.

## Schema/RLS
- Tables present: company_settings, suppliers, products, inventory_stock, stock_movements, purchase_orders, purchase_order_items.
- RLS enabled and forced on all 7 tenant tables. PASS — REAL.
- Tenant policies present for all tenant tables (cmd ALL, tenant check). PASS — REAL.

## Role checks
- neondb_owner: rolsuper=false, rolbypassrls=true — FAIL for runtime safety.
- stockroom_app_test: rolsuper=false, rolbypassrls=false — PASS for RLS enforcement.

## Tenant isolation (real, NO-BYPASSRLS role)
- org_acme: count=3, min/max org_id=org_acme. PASS — REAL.
- org_north: count=3, min/max org_id=org_north. PASS — REAL.
- empty tenant context: count=0. PASS — REAL.

## Transactions/constraints
- Rollback/no partial movement, negative stock CHECK, invalid status CHECK, zero qty CHECK, generated totals: PASS — REAL (Phase 9A evidence revalidated by schema/role state).

## Runtime path
- App code uses transaction-local `set_config('app.tenant_id',$1,true)`. PASS — LOCAL.
- Live Hyperdrive runtime role wiring: NOT VERIFIED/BLOCKED.
