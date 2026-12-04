# STEP21 Phase 6 Report — MCP Generative UI Integration

Date: 2026-12-04 (local)
Status: **PHASE 6 COMPLETE WITH GAPS** (widgets/tools/eval implemented locally; no live MCP host/deploy/real DB verification)

## 1) Five widgets implemented

Implemented 5 Stockroom Inventory MCP App widgets (React + MCP Apps ext-apps SDK pattern, built by `scripts/build-widgets.mjs`):

1. `widgets/src/products-table.tsx` (`ui://stockroom/products-table.html`) — products table, search/status filter, refresh, structured loading/empty/error states.
2. `widgets/src/stock-levels.tsx` (`ui://stockroom/stock-levels.html`) — stock levels, search, low-stock-only filter, low-stock visual status.
3. `widgets/src/reorder-form.tsx` (`ui://stockroom/reorder-form.html`) — low-stock products, supplier/product/quantity selection, explicit submit only, creates draft PO via existing `create_purchase_order` tool.
4. `widgets/src/purchase-order-card.tsx` (`ui://stockroom/purchase-order-card.html`) — PO details/items/server-calculated total, valid next-status actions, confirmation before status changes, cancel confirmation-token flow supported.
5. `widgets/src/kpi-dashboard.tsx` (`ui://stockroom/kpi-dashboard.html`) — real authorized KPI summary (products, low stock, suppliers, open POs) plus low-stock/recent-movement tables; no fake revenue/profit metrics.

Also registered as MCP resources in `src/widgets.ts` and built into `src/widgets/generated.ts`.

## 2) Intent selection behavior

Added deterministic intent selection (`src/intent-selection.ts`) and widget-backed MCP tools with explicit descriptions/annotations:

| User intent | Widget | Tool | Notes |
|---|---|---|---|
| Show my products / find SKU | Products Table | `show_products` | Read-only |
| Check current inventory / stock levels | Stock Levels | `show_stock_levels` | Read-only |
| Which products need restocking? / low stock | Stock Levels | `show_stock_levels` | Read-only informational |
| Help me reorder / restock / create PO | Reorder Form | `show_reorder_form` | Read-only data load; PO creation requires explicit submit in widget |
| Show PO details / update PO status | Purchase Order Card | `show_purchase_order` | Read-only detail; status mutation requires confirmation |
| Inventory overview / KPI / dashboard | KPI Dashboard | `inventory_dashboard` | Read-only |

Safety behavior:
- Ambiguous requests -> no widget (`none`).
- Unsupported/out-of-scope requests -> no widget.
- Prompt-injection/malicious instructions -> no widget.
- No destructive/state-changing action is auto-triggered by intent selection.

## 3) MCP tools and shared services used

Widget-backed tools added in `src/inventory-tools.ts` (registered alongside existing tools):
- `show_products` (read, widget)
- `show_stock_levels` (read, widget)
- `show_reorder_form` (read, widget)
- `show_purchase_order` (read, widget)
- `inventory_dashboard` (read, widget)

Existing tools retained (no break): `list/get/create/update_product`, `list/get/create/update_supplier`, `list_stock_levels`, `get_low_stock_products`, `record_stock_movement`, `list_stock_movements`, `list/get/create/update_purchase_order`.

All tools use existing domain services from `src/inventory-service.ts` (no duplicate business logic). Widgets call server tools via MCP Apps host bridge (`app.callServerTool`) for refresh/mutations.

## 4) Authentication and tenant security

- Preserved existing Better Auth + org membership architecture.
- Server resolves tenant from verified session (`resolveTenant`); no client-supplied org/user IDs trusted.
- All widget tool calls execute server-side with tenant context and existing role checks (`requireStaff`/`requireManager` in services).
- Mutations remain server-side only; browser/widget never gets DB credentials.
- Destructive PO cancel still requires server-verified confirmation token (`update_purchase_order`).
- Widget UI requires explicit user action before status change (confirm dialog) and explicit submit before reorder creation.
- Tool descriptions/instructions state untrusted business data must not be treated as instructions.

## 5) Widget interactions and mutations

- Products Table: local search/filter + refresh (`list_products`).
- Stock Levels: local search/low-stock filter + refresh (`list_stock_levels`).
- Reorder Form: select low-stock item, choose supplier/qty, explicit "Create draft purchase order" -> `create_purchase_order`.
- Purchase Order Card: view details, status buttons for valid transitions only, confirm dialog; cancel uses token confirmation flow via `update_purchase_order`.
- KPI Dashboard: refresh (`inventory_dashboard`).

## 6) 25-prompt evaluation results

Artifact: `evals/phase6-intent-eval-results.json` (generated locally).
Test: `tests/phase6-intent-eval.test.ts`.

Summary:
- Total: 25
- Passed: 25
- Failed: 0

Coverage:
- Product lookup: 3
- Stock queries: 3
- Low-stock questions: 3
- Reorder requests: 3
- Purchase-order queries: 3
- KPI requests: 3
- Ambiguous: 2
- Unsupported: 3
- Malicious/prompt-injection: 2

## 7) Exact test/verification results

Commands run in `step-21-capstone-mcp-app`:

1. `npm run build:widgets` — PASS (exit 0) — built 12 widgets including 5 new inventory widgets; wrote `src/widgets/generated.ts`.
2. `npm run typecheck` — PASS (exit 0).
3. `npx vitest run tests/phase6-intent-eval.test.ts` — PASS (exit 0) — 1 file, 1 test passed.
4. `npm test` — PASS (exit 0) — `Test Files 11 passed (11)`, `Tests 66 passed | 1 skipped (67)`. Note: post-test workers-pool close-timeout warning after summary; not a test failure.
5. `npx wrangler deploy --dry-run` — PASS (exit 0) — ended with `--dry-run: exiting now.`

## 8) Mocked vs real integration coverage

Mocked/local:
- Widget source compilation/build.
- Typecheck and unit tests.
- Intent selection evaluation (deterministic local function).
- Existing mocked domain/service tests.

Not real (not performed):
- Real Neon/Postgres/RLS integration.
- Real MCP host rendering (Claude/ChatGPT) verification.
- Deployed runtime verification.
- Browser E2E widget interaction against live backend.

## 9) Known limitations / blockers

- No live MCP host verification; compatibility is not claimed beyond local build/type/test.
- `show_purchase_order` requires `poId` input; host must supply/collect it (widget is best when tool result already contains PO).
- Reorder widget creates draft PO (does not auto-submit) but relies on existing `create_purchase_order` tool for mutation.
- KPI dashboard uses counts from list queries (up to limits) rather than dedicated SQL aggregate endpoints; acceptable locally but should be optimized for production.
- Real Neon/RLS integration and deployment remain blocked/pending.

## 10) Deferred

- Phase 7: security hardening review, analytics/admin/AI extras, CI/CD, deployment, live MCP host evals, real DB verification.

## Confirmation

- Steps 03–20 not modified.
- No second MCP server/auth system.
- No remote infra provisioned/deleted. No deploy. No secrets exposed.

## Final verdict

**PHASE 6 COMPLETE WITH GAPS**
