# Step 21 - Demo Script and Project Defence Notes

## Three-minute demo script

| Time | Show | Say |
|---|---|---|
| 0:00-0:20 | Landing page `/` | "Stockroom Inventory: an AI-native inventory and purchasing workspace for small distributors, built as a remote MCP app." |
| 0:20-0:45 | Sign in -> dashboard | "Better Auth signs me in; my organization and role are resolved server-side. The dashboard shows real counts, low stock and recent movements." |
| 0:45-1:15 | Products -> add product; Stock Movements -> receive 5 | "Product and stock changes are real Neon records, tenant-scoped by row-level security." |
| 1:15-1:40 | Low Stock / Stock Levels | "Low-stock detection is computed from on-hand versus reorder point - no fake alerts." |
| 1:40-2:00 | Suppliers -> Purchase Orders -> open a PO | "Server-calculated line totals; status transitions are validated." |
| 2:00-2:20 | Attempt cancel PO | "A destructive action requires a sealed confirmation token bound to my org, user and arguments." |
| 2:20-2:45 | Claude (when connected): "Show my products" -> products table; "Which products need restocking?" -> stock levels; "Help me reorder" -> reorder form | "The model picks the screen from intent; the same tools back the web app. Fallback: the web pages." |
| 2:45-3:00 | MCP Tools page + Billing | "Copy the MCP URL to connect a host. Plans are monthly only: Free Beta, $19 Starter, $49 Growth, $99 Business." |

## Project defence notes (up to ten minutes)

### Architecture
- Cloudflare Worker `learn-mcp-step-21-staging`, `createMcpHandler` for `/mcp`, Better Auth for identity, Neon Postgres for data, RLS for tenancy, MCP Apps widgets for screens.
- One server instance per request, built with the verified tenant context.

### Better Auth
- Central auth, organization plugin, roles. First sign-up creates an organization and an admin membership.
- Sessions verified per request; membership re-read so removal/demotion applies immediately.

### Neon PostgreSQL and RLS
- `org_id` on every tenant row; `set_config('app.tenant_id', $1, true)` per transaction on one connection.
- Policies use `USING` + `WITH CHECK`. RLS enabled and forced on every tenant table.
- Runtime role `stockroom_app_test`: `rolsuper=false`, `rolbypassrls=false`. `neondb_owner` is migrations only.

### Tenant isolation decision
- The tenant is never an input. It comes from the verified session/token membership, and the database enforces it again. Defence: "Even if a route had a bug, RLS would still block another company's rows; and the runtime role cannot bypass RLS."

### MCP tools and MCP Apps
- Inventory/purchasing tools with annotations, structured content and recoverable errors.
- Five widget-backed tools: products table, stock levels, reorder form, purchase-order card, KPI dashboard.

### Intent selection
- The model picks widget tools from their descriptions; a deterministic selector is the eval harness (25 prompts, 25/25 local).

### Security decisions
- Audience/scope-checked MCP auth, least-privilege tools, sealed confirmations, untrusted-data wrapping, verified Stripe webhooks, no client-supplied org/price.

### Extras
- KV-cached company settings, Durable Object drafts/rate limits, Skills over MCP, self-serve billing (Stripe unconfigured here).

### Running costs
- Workers Free $0, KV $0 at this scale, DO within free allocation ($5 Workers Paid if exceeded), Neon Free $0. Stripe 2.9% + $0.30 per charge.

### Architecture deviations
- Auth DB is Neon Postgres instead of D1 (free-tier D1 limit), under the owner's migration order.
- No Hyperdrive binding (account limit); Neon serverless driver with a Worker secret.

### Known limitations
- Claude/ChatGPT host connection not verified in this environment; no screenshots/videos.
- Stripe checkout/portal not verified without a key.
- Client validation pending.
- Auth tables not RLS (Better Auth-owned).
