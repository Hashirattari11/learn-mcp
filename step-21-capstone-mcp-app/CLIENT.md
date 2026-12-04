# CLIENT.md — Stockroom Inventory (Handover)

## Product overview
Stockroom Inventory is Stockroom's inventory and purchasing app for small distributors/retailers. It supports authenticated company users managing products, stock, suppliers, and purchase orders through a web app and MCP tools/widgets.

## User roles & permissions
- **Manager/Owner/Admin:** manage products, suppliers, purchase orders (create/update/status transitions), and view all inventory data.
- **Staff/Member:** view inventory data and record stock movements (per current service rules).
- **Unauthenticated:** no access to `/app/*` or protected API; redirected to sign-in.
- **No org membership:** blocked from tenant data.

Roles are enforced server-side (Better Auth session + org membership + service checks). Tenant is resolved server-side.

## Main workflows
- Sign in → open dashboard/app pages.
- Create/update/archive products.
- View stock levels, low stock, and stock movement history.
- Record stock movement (receive/sell/adjust) with validation.
- Create suppliers and purchase orders.
- Review PO details and update status (confirmation required for destructive/cancel flow).

## Products / Stock / Suppliers / Purchase Orders
- **Products:** SKU/name/category/cost/reorder point/qty, active/archive.
- **Stock:** on-hand by product/location, movement history, low-stock detection.
- **Suppliers:** code/contact/terms/lead time, linked to products/POs.
- **Purchase Orders:** draft-to-received/cancelled transitions, server-calculated line totals, line items.

## Dashboard & MCP capabilities
- Dashboard/KPI widget shows real aggregate inventory counts (no fake revenue/profit metrics).
- MCP tools expose the same domain operations; 5 widgets support product lookup, stock levels, reorder form, PO detail, KPI dashboard.
- Mutations require explicit user action/confirmation where applicable.

## Current functionality vs placeholders
**Implemented (local/code):** landing page, auth-protected app pages, inventory CRUD flows, MCP tools/widgets, RLS schema, tests.
**Not live-verified:** real deployed Worker runtime, real browser E2E, real Claude/ChatGPT MCP host, true parallel concurrency proof.

## Handover instructions
- Use `NOTES.md` for setup/commands/env names.
- Use `SECURITY.md` for threat model and role/RLS requirements.
- Before go-live: provision isolated Cloudflare resources, configure NO-BYPASSRLS DB role for runtime, run real DB/browser/MCP smoke tests.

## Known limitations / outstanding requirements
- Step 21 Cloudflare runtime infra not provisioned (D1/KV/Hyperdrive/Worker placeholders).
- DB runtime role must be NO-BYPASSRLS (neondb_owner bypasses RLS).
- No production deploy or live host verification evidence.
- NOTES/CLIENT/DISTRIBUTION are documentation only; no live URLs/credentials included.
