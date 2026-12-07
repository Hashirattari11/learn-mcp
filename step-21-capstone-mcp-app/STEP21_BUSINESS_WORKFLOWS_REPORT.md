# Step 21 - Business Workflows Report (2026-12-07)

Staging: https://learn-mcp-step-21-staging.hashirattari73.workers.dev (Version `5b858086`)

Statuses: VERIFIED / FIXED AND VERIFIED / PARTIAL / BLOCKED / NOT IMPLEMENTED.

## Customer Orders - FIXED AND VERIFIED

- What existed: draft/confirmed/fulfilled/cancelled sales orders with catalog-only items.
- What was broken: items required a catalog product; no processing/shipping states; no history; no reservation.
- Root cause: minimal order model from the first capstone pass plus an order-item `product_id NOT NULL` constraint and FK.
- What changed:
  - Manual (non-inventory) items: `product_id` optional, `item_name`, `sku`, `is_catalog_item`.
  - State machine: draft -> confirmed -> processing -> ready_to_ship -> shipped -> delivered; cancel from draft/confirmed/processing/ready_to_ship; legacy `fulfilled` kept.
  - Confirm reserves stock; ship deducts stock and records one `sold` movement per product (unique partial index makes retries idempotent); cancel releases reservations.
  - Status history table; order detail dialog (items, history, movements); search + status filter.
  - Contact, shipping, discount and tax fields.
- Tables: `sales_orders`, `sales_order_items`, `sales_order_status_history`, `inventory_stock`, `stock_movements`, `customers`.
- API: `GET/POST /api/app/sales-orders`, `GET /api/app/sales-orders/:id`, `POST /api/app/sales-orders/:id/status`, `POST /api/app/sales-orders/:id/pay`.
- UI: `/app/orders` (Customer Orders), `/app/sales` (Sales Overview).
- MCP: `list_customer_orders`, `get_customer_order`, `create_customer_order`, `update_customer_order_status`.
- Live test: create (catalog + manual), confirm (reserved 2), ship (on-hand 5 -> 3, reserved 0, 1 movement), duplicate ship rejected 400, deliver 200, history draft/confirmed/shipped/delivered, manual item shipped with no stock change, cross-tenant GET/status 404.
- Tests: `tests/phase11-orders-assistant.test.ts`, `tests/phase9-payments.test.ts`, suite green.

## Sales Overview - FIXED AND VERIFIED

- Real aggregates per tenant: order counts and value by status, paid totals, recent orders, top products.
- Order value is explicitly not collected money; collected is only `payment_status = 'paid'` (Stripe webhook).
- API `GET /api/app/sales-summary`; UI `/app/sales`. Live response shows real order/product totals.

## Products - PARTIAL

- VERIFIED: create, read, update, archive, search, category filter, pagination; cost price; reorder point (minimum threshold); current stock through stock pages; stock history through Stock Movements.
- Added: `selling_price_cents` (schema, service, forms pass-through).
- Not implemented: a dedicated product detail page combining stock and history; contact-person/address fields on suppliers.

## Stock Management - PARTIAL

- VERIFIED: received/sold/adjustment movements, immutable movement rows, low-stock detection, negative-stock refusal, atomic stock updates.
- Not implemented: explicit movement reasons for customer return, supplier return, damage/loss; returns workflow.

## Suppliers and Purchase Orders - PARTIAL

- VERIFIED: supplier create/list/get/update; purchase-order create/list/get/status transitions; reorder page creates draft POs.
- Not implemented: partial receiving workflow with receiving history (goods receipt updates stock exactly once).

## Reorder - PARTIAL

- VERIFIED: low-stock listing and draft purchase-order creation from the reorder page.
- Not implemented: automatic suggestion quantities that subtract outstanding POs, approve/reject suggestion state.

## Dashboard and Analytics - VERIFIED

- Real tenant-scoped counts, low stock, recent movements and order snapshots; analytics charts from real records; empty states, no fake data.

## AI Assistant - FIXED AND VERIFIED

- What existed: a rule-based chat widget and a removed assistant page.
- What was broken: no real model integration.
- What changed: provider abstraction (`src/assistant.ts`): Workers AI (default `@cf/meta/llama-4-scout-17b-16e-instruct`, overridable with `AI_MODEL`) or OpenAI when `OPENAI_API_KEY` is set; company snapshot built from real tenant data; read-only system prompt; history sanitization; setup screen and honest provider errors.
- Tables: none (stateless; conversation lives in the browser session).
- API: `GET/POST /api/app/assistant`. UI: `/app/ai-assistant`.
- Live: provider configured; answer for org A correctly reported its real product; org B received its own empty context (0 products) - tenant isolation verified.
- Not implemented: AI-initiated write actions (no confirm-and-execute tool loop).

## MCP - FIXED (OAuth) / PARTIAL (host session)

- Fixed dynamic client registration (wrong OAuth foreign keys) and verified 201 + authorize 302 to sign-in.
- Sales tools now registered alongside inventory, widgets and extras.
- Host connection completion still needs the owner's browser sign-in/consent.

## Billing - PARTIAL / BLOCKED

- Plans and UI ($0/$19/$49/$99 monthly), server-side price mapping, checkout/portal APIs, webhook verification, entitlement enforcement and tests exist.
- Live checkout/portal/webhook BLOCKED: no Stripe keys in this environment; the UI says so.
