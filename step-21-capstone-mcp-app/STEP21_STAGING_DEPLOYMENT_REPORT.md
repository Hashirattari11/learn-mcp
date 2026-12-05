# Step 21 - Staging Deployment Report (2026-12-06)

## Deployment

| Item | Value |
|---|---|
| Worker | `learn-mcp-step-21-staging` |
| URL | https://learn-mcp-step-21-staging.hashirattari73.workers.dev |
| MCP endpoint | https://learn-mcp-step-21-staging.hashirattari73.workers.dev/mcp |
| Account | `hashirattari73` (owner's Cloudflare account) |
| Environment | `staging` only; production not deployed (requires owner approval) |
| Latest Version ID | `dac716bb-3b4b-4403-9a55-58fdf0c04c61` |
| HTTPS | Yes (workers.dev certificate) |

## Bindings

- KV: `stockroom-step21-staging-kv` (`de01eff19dd147e088360de78a483df3`)
- Queue: `step21-staging-order-events` (producer + consumer)
- Workflow: `stockroom-step21-inventory-report-staging`
- Durable Objects: `USER_STATE`, `COMPANY_USAGE`
- AI: Workers AI binding
- No D1 and no Hyperdrive (documented deviation; auth and business data both use Neon, connection via the `DEV_NEON_URL` secret)

## Secrets (names only)

`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `MCP_RESOURCE_URL`, `REQUIRE_SAFE_DB_ROLE`, `DEV_NEON_URL`.

Stripe secrets are **not** set in staging yet (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_*`), so billing pages render but checkout/portal return `BILLING_NOT_CONFIGURED`.

## Live smoke tests (real HTTP)

| Check | Result |
|---|---|
| Landing `/` | 200 |
| `/sign-in` | 200 |
| All `/app/*` pages (dashboard, products, stock, movements, low stock, suppliers, POs, reorder, analytics, sales, orders, MCP tools, team, billing, settings) | 200 authenticated |
| `/api/app/products` | 200 JSON |
| `/api/app/billing` | 200 JSON (Free Beta, 4 plans) |
| `/mcp` unauthenticated POST | 401 |
| `/app/dashboard` unauthenticated | 302 to `/sign-in` |
| Sign-up / sign-in | 200; organization + admin membership created |
| Sign-out with Origin header | 200; dashboard then 302, API then 401 |
| Sign-out without Origin | 403 (CSRF protection; expected) |
| Cross-tenant test (2 organizations) | Other org gets 404 for read/update/delete, empty list, 404 on cross-tenant sales item |

## Database

- Neon project `stockroom-step21-test`, branch `br-withered-dawn-bcdplxu9`, PG17.
- Runtime role `stockroom_app_test`: `rolsuper=false`, `rolbypassrls=false`.
- RLS enabled+forced on all tenant/business/billing tables.

## Not verified

- Real Claude/ChatGPT host connection (OAuth + tool calls + widget rendering).
- Stripe Checkout / Customer Portal / real webhook delivery (no Stripe key).
- Browser E2E (no browser automation run against these pages in this pass).
