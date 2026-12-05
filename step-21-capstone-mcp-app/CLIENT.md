# CLIENT.md - Stockroom Inventory Handover

> **Validation status:** no real small-business client or classmate acting as a client was available in this
> environment. The discovery notes, proposal and acceptance tests below are prepared, but the client interview,
> live demo feedback and client-run acceptance results are **PENDING**. Nothing here is presented as a completed
> customer interview.

## Discovery notes (prepared, NOT CONDUCTED)

Questions for a 30-minute interview with a small distributor or retailer:

1. How do you track stock today (spreadsheet, notebook, software)? How many SKUs and locations?
2. Who counts stock, who orders, and who approves spending?
3. What goes wrong most often: stockouts, overstock, lost purchase orders, wrong prices?
4. Which tools do your people already use (Claude, ChatGPT, WhatsApp, Excel)?
5. What would a "good week" look like for your stockroom?

Working assumptions until the interview happens (all tenant-scoped, no fake data):

- 1-3 staff plus an owner/manager.
- 10-500 SKUs in one location.
- Owner approves orders; staff receive stock.
- They want answers in chat and a simple web fallback.

## One-page proposal

**Stockroom Inventory** - an AI-native inventory and purchasing workspace for small distributors.

- Ask in Claude/ChatGPT ("what is low stock?", "reorder these") and get the right screen.
- Web workspace for products, stock levels, movements, suppliers, purchase orders, sales orders and customers.
- Each company's data is isolated with Postgres row-level security and a least-privilege runtime role.
- Safe by design: server-derived tenant, role checks, sealed confirmation before destructive actions.

**Deliverables:** deployed MCP server + web app, documentation, tests, evaluation set, handover.

## Scope and exclusions

**In scope**

- Better Auth sign-in and one organization per account with roles.
- Inventory: products, stock levels, movements, low stock.
- Purchasing: suppliers, purchase orders, reorder flow.
- Sales orders and customers (distinct from supplier purchase orders).
- 5 MCP Apps widgets and the MCP tool surface.
- Billing page with Free Beta and monthly plans (Stripe checkout when configured).
- Tenant isolation with RLS, tests, staging deploy.

**Out of scope (not implemented, not faked)**

- Annual subscriptions.
- Enterprise dedicated database tier.
- SSO.
- Semantic search over documents.
- Full customer-sales pipeline / CRM.
- Mobile native apps.
- Real AI model in the in-app chat widget (it is data-backed, not generative).
- Live Stripe payments until the Stripe account is verified and authorized.

## Monthly price and operating costs

| Item | Cost |
|---|---|
| Cloudflare Workers (Free) | $0 (100k requests/day) |
| Workers KV | $0 at this scale (100k reads/day) |
| Durable Objects | $0 within free allocation; $5/month Workers Paid if exceeded |
| Neon Postgres (Free) | $0 (0.5 GB storage, autosuspend) |
| Stripe | 2.9% + $0.30 per successful charge (test mode now) |
| **Suggested client price** | **$19/month Starter**, $49 Growth, $99 Business |

Reasoning: at a small client's volume, infrastructure is near zero, so the price pays for support, usage headroom and the reorder-review service. Free Beta stays available.

## Live demo feedback

**PENDING** - no client demo was held in this environment. Do not treat this section as feedback.

## Acceptance tests (client's words) and results

| # | Test in the client's words | Result |
|---|---|---|
| 1 | "Only my company's products show when my team signs in." | **VERIFIED INTERNALLY** - live cross-tenant test: a second organization could not read, update or delete the first company's product (404) and saw an empty list. Client-run: PENDING. |
| 2 | "A staff member cannot delete or change my purchase orders." | **VERIFIED INTERNALLY** - service role checks and tests (`requireManager`). Client-run: PENDING. |
| 3 | "When I cancel a purchase order, the app asks me first." | **VERIFIED INTERNALLY** - sealed confirmation token required; widget confirm dialog. Client-run: PENDING. |
| 4 | "If I ask for low stock in Claude, I get the stock screen." | **LOCAL PASS** (intent eval), **HOST PENDING** - Claude/ChatGPT connection not verified here. |
| 5 | "I can see what my plan is and what it costs." | **VERIFIED INTERNALLY** - `/app/billing` renders Free Beta and the $19/$49/$99 monthly plans; Stripe checkout PENDING (no Stripe key). |

## Handover instructions

- Setup, commands and environment names: `NOTES.md`.
- Threat model and security evidence: `SECURITY.md`.
- Deploy/rollback: `STEP21_RELEASE_AND_ROLLBACK.md`.
- Staging: https://learn-mcp-step-21-staging.hashirattari73.workers.dev
- MCP: https://learn-mcp-step-21-staging.hashirattari73.workers.dev/mcp

## Known limitations

- Claude/ChatGPT host integration not verified in this environment.
- Stripe live checkout not configured; billing is test-mode-ready but unverified against Stripe.
- Client validation and demo feedback are pending.
- No annual plan.
