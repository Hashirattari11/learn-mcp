# Step 21 - Complete Functional Test Report (2026-12-07)

QA pass against the deployed staging app. No application code was modified in this round.
Staging: https://learn-mcp-step-21-staging.hashirattari73.workers.dev (Version `add78899`)
Accounts: two existing isolated organizations (`audit-a...`, `audit-b...`); no new accounts were created.

## Summary

| Metric | Count |
|---|---:|
| Total tests | 91 |
| PASS | 76 (74 direct + 2 verified separately with a no-redirect client) |
| FAIL | 7 |
| BLOCKED | 6 |
| PARTIAL | 1 |
| INFO | 1 |

The "FAIL" on AUTH04 (unauth page) and MCP04 (authorize redirect) in the automated run was a test-harness artifact: the Python client followed the 302. Re-checked with a no-redirect client: `/app/dashboard` -> 302 and authorize -> 302 to `/sign-in`. Both PASS.

## Passed coverage (IDs)

- Pages P01-P16: all 16 app pages 200 authenticated.
- AUTH01-05: sign-in both orgs, unauth API 401, unauth page 302 (verified), CSRF sign-out without Origin 403.
- SUP01-02: create/edit supplier.
- PR01-07: create/edit/search/filter/duplicate-SKU 409/persistence/selling price/stock history endpoint.
- INV01, INV03, INV05: receive stock, negative stock refused, low-stock detection.
- CO01-CO04, CO06-CO12: order with catalog item, manual item, multiple mixed items, manual-only order, confirm reserves, processing, ship, movement created, cancel releases, details with history and movements.
- PO02, PO05, PO06: submit PO, PO does not increase stock, PO readable.
- RO04: no automatic supplier order is sent (draft PO only).
- SA01-SA06: real order-based sales totals, status distinction, real chart sources, unpaid not reported as collected, empty state.
- AI00-AI06: real Workers AI provider configured and all six questions answered from company data.
- MCP01-04: endpoint 401, discovery, DCR 201, authorize 302 (verified).
- B01-B04, B07: plan display, 4 exact plans, checkout session creation, webhook handling, entitlement logic.
- SEC01-05: cross-tenant read/update/order, invalid input 400, sealed confirmation.

## Failed tests (details)

### F1 - INV02 / INV04: stock adjustment fails (critical)
- Action: `POST /api/app/stock-movements` with `movementType: "adjustment"`, `quantity: -2`.
- Expected: on-hand 10 -> 8 and a movement row.
- Actual: HTTP 500 `INTERNAL`; on-hand unchanged; movement history missing the adjustment.
- Root cause: the app Zod enum uses `adjustment`, but the database CHECK allows `adjusted`:
  `movement_type TEXT CHECK (movement_type IN ('received','sold','adjusted','reserved','released'))`.
  The insert violates the CHECK and is surfaced as a generic 500.
- Files: `src/inventory-service.ts` (`movementSchema`, `movementDelta`, `recordStockMovement`),
  `db/migrations/002_inventory_3nf.sql` (`stock_movements`).
- Evidence: 500 response; stock row unchanged; `movement history count=1`.
- Recommended fix: align the enum (use `adjusted` in the app or migrate the CHECK), and map DB constraint errors to a 400 `VALIDATION`.

### F2 - CO05: no order edit endpoint
- Action: `PATCH /api/app/sales-orders/:id`.
- Expected: update notes/items while draft.
- Actual: 404 (route does not exist).
- Root cause: only create/get/list/status/pay are implemented.
- Files: `src/app-api.ts`, `src/sales-service.ts`, `src/ui/extra-pages.ts` (orders page).
- Recommended fix: add `updateSalesOrder` limited to draft orders with tenant-scoped items replacement and a status-history note.

### F3 - PO01: duplicate product line returns 500 instead of a validation error
- Action: create a PO with the same product twice.
- Expected: 400/409 with a clear message (or merge quantities).
- Actual: HTTP 500 INTERNAL.
- Root cause: unique constraint `(org_id, po_id, product_id)` on `purchase_order_items`; the DB error is not mapped.
- Files: `src/inventory-service.ts` (`createPurchaseOrder`), `src/app-api.ts` (`errRes`).
- Recommended fix: aggregate duplicate lines or return a 400 `VALIDATION`; map unique violations.

### F4 - PO03: no receiving workflow
- Action: `POST /api/app/purchase-orders/:id/receive`.
- Expected: partial receive -> stock-in once -> status partially received.
- Actual: 404; no receiving route or service.
- Root cause: not implemented (documented blocker).
- Files: `src/inventory-service.ts`, `src/app-api.ts`, `src/ui/inventory-pages.ts`.
- Recommended fix: receiving table + per-item received quantities + atomic stock-in with idempotency.

### F5 - RO01: no GET reorder endpoint
- Action: `GET /api/app/reorder`.
- Expected: reorder candidate list.
- Actual: 404. The Reorder page instead reads `/api/app/low-stock` and posts to `/api/app/reorder`.
- Recommended fix: document the API or add a single suggestions endpoint.

### F6 - RO02: no reorder suggestions endpoint / approval state
- Action: `GET /api/app/reorder-suggestions`.
- Expected: suggested quantities minus outstanding PO quantities, editable and approvable.
- Actual: 404; only direct PO creation from the reorder page exists.
- Files: `src/app-api.ts`, `src/ui/inventory-pages.ts`.
- Recommended fix: suggestion service (low stock + open PO quantities), approve -> draft PO.

### F7 (PARTIAL) - RO03
- Direct draft-PO creation works (201, status draft), but there is no suggestion state to approve/reject.

## Blocked tests

| ID | Test | Why blocked |
|---|---|---|
| MCP05 | Token validation in a real host | Needs interactive Claude/ChatGPT sign-in and consent |
| MCP06 | Tool discovery in a real host | Same |
| MCP07 | Tool execution in a real host | Same |
| MCP08 | MCP tenant isolation in a real host | Same (DB-level isolation is covered by SEC tests) |
| B05 | Subscription status after payment | No completed card payment; no subscription webhook with an org mapping |
| B06 | Billing portal | No Stripe customer until a checkout completes |

## Category assessments

- **Critical bugs:** stock adjustment 500 (F1); duplicate PO line 500 (F3).
- **Broken forms/buttons:** order edit missing (F2); reorder approval missing (F6).
- **Authentication issues:** none found; CSRF origin protection works; `/sign-up` redirects to `/sign-in`.
- **MCP issues:** OAuth registration and authorize fixed and verified; full host session still unverified.
- **AI integration:** real Workers AI provider answers from tenant data (6/6 questions); read-only by design; no write actions.
- **Stripe issues:** plans, checkout creation and webhooks verified in the test sandbox; the account stays Free because no payment/subscription has been completed (webhook state is the only source of paid access); portal blocked without a customer.
- **Database/inventory consistency:** RLS forced and runtime role NO-BYPASSRLS (verified separately); reservations and shipping movements are consistent; the adjustment path is broken.

## Prioritized repair plan

1. **P0** Fix the adjustment enum mismatch (F1) and map DB constraint errors to 400.
2. **P1** Order editing for drafts (F2).
3. **P1** Purchase-order receiving with idempotent stock-in (F4).
4. **P1** Duplicate PO line validation (F3).
5. **P2** Reorder suggestions + approval state (F5, F6).
6. **P2** Complete a Stripe test-mode payment and verify portal (needs browser).
7. **P2** Complete a real Claude/ChatGPT host session.

## Honest usability assessment

Stockroom is usable today for basic inventory, purchasing and customer-order operations: auth, tenancy, catalog, stock in/out, order reservation/shipping, sales totals and the AI assistant all work on staging. It is **not yet fully usable for real business operations without caveats** because stock adjustments fail, orders cannot be edited, and purchase orders cannot be received. Those three gaps should be fixed before calling the product production-ready.
