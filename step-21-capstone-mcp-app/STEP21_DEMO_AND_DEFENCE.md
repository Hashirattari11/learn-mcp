# Step 21 - Demo Video and Project Defence: Recording Plan

**Status: NOT RECORDED.** No video file or link exists, and none is claimed. This document is the complete
shot list and structure for recording them.

Official requirements (Step 21 README + `SUBMITTING.md` section 10):

- **Demo video:** up to 3 minutes, link in `NOTES.md`.
- **Project defence:** a screen recording **with your voice**, up to 10 minutes for the capstone, hosted on a
  link the grader can open without signing in (unlisted YouTube, Loom or shared Drive), link in `NOTES.md`
  and in the submission form. It must cover: (1) it works in Claude/ChatGPT in under a minute, (2) one tool
  end to end, (3) one tenant-isolation decision, (4) one change you made. It must be in your own words.

## Recording setup

- Screen: 1920x1080, browser at 100% zoom, no private tabs, no secrets on screen.
- Mic: quiet room, test 10 seconds before recording.
- Tools: OBS Studio (Windows) or Xbox Game Bar (`Win+G`) for the demo; any screen recorder with mic for the defence.
- Sign in with a demo account that has real sample data. Never show a password, cookie, token or connection string.
- Suggested local file names (gitignored / not committed - videos are submitted as links):
  - `demo-stockroom-step21.mp4` (<= 3 min)
  - `defence-stockroom-step21.mp4` (<= 10 min)

## Demo video shot list (3 minutes)

| # | Time | Screen / action | Narration (say it in your own words) |
|---|---|---|---|
| 1 | 0:00-0:10 | Landing page `https://learn-mcp-step-21-staging.hashirattari73.workers.dev/` | "This is Stockroom Inventory, an inventory and purchasing workspace for small distributors, built as a remote MCP app." |
| 2 | 0:10-0:25 | Click `Sign in`; sign in; dashboard loads | "Better Auth signs me in. My company and role are resolved on the server from my membership." |
| 3 | 0:25-0:40 | Dashboard: KPIs, low stock, recent movements | "Everything here is real data from my company's workspace - no demo numbers." |
| 4 | 0:40-1:00 | Products -> `Add product` -> fill SKU/name/supplier/cost -> save | "Products are Neon records, scoped to my organization by row-level security." |
| 5 | 1:00-1:20 | Stock Movements -> receive 5 units for that product | "Receiving stock writes a movement and updates on-hand in one transaction." |
| 6 | 1:20-1:35 | Stock Levels and Low Stock | "Low stock is computed from on-hand versus the reorder point." |
| 7 | 1:35-1:50 | Suppliers -> create supplier; Purchase Orders -> open/create a PO | "Supplier purchasing uses purchase orders with server-calculated totals." |
| 8 | 1:50-2:05 | Open a PO, click cancel -> confirmation appears -> dismiss | "Destructive actions need a sealed confirmation bound to my company and arguments." |
| 9 | 2:05-2:30 | In Claude (if connected): "Show my products" -> products widget; "Which products need restocking?" -> stock widget; "Help me reorder" -> reorder form | "The model chooses the screen from intent. If Claude is not connected, show the same pages in the web app instead and say so." |
| 10 | 2:30-2:45 | Orders: confirm a sales order, collect payment (or show the disabled state honestly) | "Sales orders are separate from supplier purchase orders. Payments are Stripe-backed when configured." |
| 11 | 2:45-2:55 | Billing page | "Monthly plans only: Free Beta, Starter $19, Growth $49, Business $99." |
| 12 | 2:55-3:00 | MCP Tools page, copy the MCP link | "This is the MCP URL you connect in the host. Thanks for watching." |

Fallback: if Claude/ChatGPT are not connected, demo the web app only and say "host integration is not verified
in this recording".

## Ready-to-record Stockroom demo (seeded workspace)

Sign in as the workspace owner, then record these screens in order (about 3 minutes):

1. **Dashboard** - real KPI counts, low-stock alert, recent movements. Say: "Every number is from this company's Neon data."
2. **Products** - open A4 Paper Ream: on hand is below its reorder point. Show Black Pen Box and White Labels with healthy stock.
3. **Stock Movements** - show the received entries and the shipped movement created by a customer order. Say: "Movements are immutable; shipping writes one movement in the same transaction."
4. **Low Stock** - A4 Paper Ream appears because on-hand <= reorder point.
5. **Suppliers** - Karachi Paper Co. and Indus Packaging.
6. **Purchase Orders** - open PO-DEMO (submitted) and show its items/total. Mention that receiving is the next workflow.
7. **Customer Orders** - open the Orders page: Ayesha Traders (draft, catalog + manual Gift Wrapping item), Bilal Store (confirmed, stock reserved), Usman Wholesale (shipped, stock deducted).
8. **Order details** - click View on Usman Wholesale: items, status history, stock movements.
9. **Sales** - real totals by status and top products; point out that unpaid value is not collected money.
10. **AI Assistant** - ask "Which products are low in stock and what purchase orders are open?" and show the answer built from this workspace.
11. **MCP Tools** - copy the MCP URL and show the Claude connection steps.
12. **Billing** - Free Beta plus the $19/$49/$99 monthly plans.

Do not show passwords, cookies or the API keys. Record with OBS or Xbox Game Bar, upload unlisted, and put the link in `NOTES.md`.

## Project defence outline (up to 10 minutes, with voice)

Talk through your own code. Open the repo at the tag. Suggested structure:

### 1. It works (under 1 minute)
- Show the deployed app or, if no host session, the web app + `/mcp` returning 401 unauthenticated.
- Do not claim Claude/ChatGPT works unless you show it.

### 2. One tool, end to end
Pick `create_product` (or `record_stock_movement`):
- `src/inventory-tools.ts`: input schema (`productCreateSchema.shape`), annotations.
- `src/inventory-service.ts`: `createProduct` -> `requireManager(ctx)` -> `tenantTx` -> SQL insert.
- `src/db/pg-client.ts`: `forTenant()` holds one connection, `set_config('app.tenant_id', $1, true)`.
- `src/tenant.ts`: where `ctx.orgId` came from (Better Auth membership, never tool input).
- Back to the model: `ok()` wraps structured content and a short text summary.

### 3. One tenant-isolation decision
- The company comes from the verified session/token membership (`resolveTenant`), never from tool arguments.
- RLS policies (`USING` + `WITH CHECK` on `current_setting('app.tenant_id', true)`) block another company's rows.
- The runtime role `stockroom_app_test` is NO-BYPASSRLS.
- The test that proves it: live staging two-organization test (other org gets 404 on read/update/delete and an
  empty list), plus `tests/isolation.test.ts` and the real Neon RLS verification.

### 4. One change you made
Example: "The first tenant query returned no workspace because Postgres lowercased the `orgId` alias. I changed it
to a quoted alias and made the lookup accept both, redeployed, and verified the dashboard loads."

### 5. Architecture and stack
- Cloudflare Worker (remote MCP server), Better Auth (org + roles), Neon Postgres (3NF + RLS), MCP Apps widgets.
- Dev/auth DB deviation: Neon Postgres instead of D1 (CF free-tier limit), documented in `NOTES.md`.

### 6. Extras and costs
- KV-cached company settings, Durable Object drafts/rate limits, Skills over MCP, self-serve billing.
- Costs: Workers Free, KV free tier, DO within free allocation, Neon Free; Stripe 2.9% + $0.30.

### 7. Security decisions
- Audience/scope-checked MCP auth, least-privilege tools, sealed confirmations, untrusted-data wrapping,
  verified Stripe webhooks, no client-supplied org or price.

### 8. Known limitations
- Claude/ChatGPT host OAuth not verified here; Stripe checkout not configured; no annual plan; auth tables
  are Better Auth-managed (not RLS).

## After recording

1. Upload unlisted (YouTube/Loom/Drive with link access).
2. Put both links in `NOTES.md` (`Demo video:` / `Project defence video:`).
3. Put the defence link in the submission form.
4. Do not commit large video files to the repository.
