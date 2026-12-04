# STEP21 Phase 2 Report (Inventory Domain Services + MCP Tools)

## Scope
Phase 2 only. Phase 0 and Phase 1 are complete with documented gaps; Phase 2 begins from that local foundation.

## 1) Implemented domain services (`src/inventory-service.ts`)
- Products: list (search/category/pagination), get, create, update, deactivate/archive.
- Suppliers: list (search/pagination), get, create, update.
- Stock: list levels, low-stock detection, record stock movement (received/sold/adjustment), movement history.
- Purchase orders: list, get (header + items + computed total), create (items + server-computed total), add items (draft-only), update (status transitions + fields).
- Validation: zod schemas for products, suppliers, movements, PO create/update; strict numeric/quantity checks.
- Business logic: server-side order totals; movement delta calculation; insufficient-stock refusal; invalid PO transitions refused; duplicate PO numbers rejected; transactional tenant-scoped DB access via `forTenant`.

## 2) Implemented MCP tools (`src/inventory-tools.ts`)
Registered core tools:
- Products: `list_products`, `get_product`, `create_product`, `update_product`
- Suppliers: `list_suppliers`, `get_supplier`, `create_supplier`, `update_supplier`
- Stock: `list_stock_levels`, `get_low_stock_products`, `record_stock_movement`, `list_stock_movements`
- POs: `list_purchase_orders`, `get_purchase_order`, `create_purchase_order`, `update_purchase_order`
All use MCP annotations, structured output, safe recoverable errors, untrusted-data wrapper, tenant-scoped services, staff/manager checks, and server-derived tenant context.

## 3) Sales-domain runtime retirement
- `src/server.ts` now registers **only** Stockroom Inventory MCP tools via `registerInventoryTools`; obsolete Step 20 sales tool registrations are removed from the live server registration surface.
- Sales source modules remain on disk (not imported by the Phase 2 server registration) for future optional extras where appropriate, documented as retained rather than exposed.
- Billing tools, billing gate, workflow tools, import tools, draft tools, search tools, skills, widget resources are not registered by the Phase 2 server registration surface.

## 4) Authentication and authorization
- Auth context comes from verified Better Auth tenant context; no client-supplied org/user IDs used as trusted authorization.
- Staff: read inventory and perform stock operations.
- Manager/owner: catalog changes and consequential purchasing operations.
- Server-side checks only; UI cannot be relied on for enforcement.

## 5) Tenant isolation strategy
- Existing tenant helpers and `forTenant` (transaction-scoped `app.tenant_id`) retained.
- Domain services wrap tenant-scoped DB operations via shared helpers.
- Cross-tenant tests simulate isolation policy; Phase 1 verification was static/mocked.

## 6) Tests and exact results
- Added: `tests/inventory-domain.test.ts` (13 tests).
- Domain helper tests: movement deltas, PO transitions, validation.
- Service tests: product CRUD, manager/staff authorization, stock-in + insufficient stock, low-stock, cross-tenant, PO totals/totals/duplicate/transitions.
- Tool tests: registration of 16 tools, structured success/error output, destructive cancellation confirmation token + tamper/replay rejection.

### Quality verification (Phase 2, local)
- `npm run build:widgets`: PASS (exit 0)
- `npm run typecheck`: PASS (exit 0)
- `npm test`: PASS (exit 0): **6 test files passed, 38 passed, 1 skipped (39)**
- `npx wrangler deploy --dry-run`: PASS (exit 0)
- Warning: post-test workers-pool close-timeout after summary only.

### Removed sales-specific tests
- Removed Step 20 sales-era test files from the Phase 2 scaffold surface: `billing.test.ts`, `billing-remediation.test.ts`, `dashboard.test.ts`, `events.test.ts`, `tenant-and-intents.test.ts`, `integration.test.ts`.

## 7) Real vs mocked verification
- Real/local: build, typecheck, vitest, wrangler dry-run.
- Mocked: domain service/tool tests use injected fake DB and simulated tenant policy; no real Neon/PostgreSQL integration executed in this phase.
- Phase 1’s real Postgres/Neon RLS verification remained blocked and is documented as not performed.

## 8) Security gaps
- Real database-level FK/RLS/integration tests pending real Neon environment.
- App-level least-privilege DB role hardening still to be configured when real Neon provisioned.
- Destructive cancellation uses sealed token when secret configured; fallback behavior must be preserved.
- No live deployment/Claude/ChatGPT/UI yet.

## 9) Remaining work for Phase 3
- Public landing page.
- Authenticated app shell/pages/dashboard/widgets.
- Full UI/UX implementation.
- MCP generative UI widget integration.
- Analytics/admin/AI pages.
- CI/CD, deploy, client validation, submission.

## 10) Confirmation
- Steps 03–20 were not modified during Phase 2 implementation.
- No remote resources touched, no deploy, no migration apply, no secrets exposed, no commit/push.

## Verdict
**PHASE 2 COMPLETE WITH GAPS**
