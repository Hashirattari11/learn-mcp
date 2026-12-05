# DISTRIBUTION.md - Stockroom Inventory (Step 21)

## Status

Directory listing is **not selected** for this release: no submission has been made to Claude's or ChatGPT's directories. This document records the deployment/distribution facts and what a listing pack would need. No fake listing or credentials are included.

## Deployment architecture

- Single Worker entry: `src/index.ts`.
- Routes: `/` (landing), `/app/*` (protected workspace), `/api/auth/*` (Better Auth), `/api/app/*` (authenticated JSON API), `/api/stripe/webhook` (verified Stripe webhooks), `/mcp` (remote MCP server).
- Widgets are bundled into `src/widgets/generated.ts` and served as `ui://` resources.
- Staging: `learn-mcp-step-21-staging` at https://learn-mcp-step-21-staging.hashirattari73.workers.dev
- Production: `learn-mcp-step-21`, not deployed (requires separate approval).

## Database requirements

- Neon Postgres, Step 21 project `stockroom-step21-test`.
- Runtime role must be least-privilege: `rolsuper=false`, `rolbypassrls=false` (`stockroom_app_test`).
- Do not use `neondb_owner`/BYPASSRLS for app runtime.
- `REQUIRE_SAFE_DB_ROLE=true` enforces the runtime guard.
- No D1 and no Hyperdrive in this deployment (free-tier limits; documented deviation).

## Environment / secret names

Configure with Wrangler secrets (never commit values):

- `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `MCP_RESOURCE_URL`
- `DEV_NEON_URL` (runtime Neon connection)
- `REQUIRE_SAFE_DB_ROLE`
- Stripe (when enabled): `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_STARTER`, `STRIPE_PRICE_GROWTH`, `STRIPE_PRICE_BUSINESS`
- Bindings from `wrangler.jsonc`: KV, queue, workflow, Durable Objects, AI

## Migration procedure

1. Select the isolated target DB/branch (never production for destructive tests).
2. Apply in order: `001_base.sql`, `002_inventory_3nf.sql`, `003_seed_two_companies.sql` (seed only for dev/test), `004_sales_orders.sql`, `005_billing.sql`, `006_sales_order_payments.sql`.
3. Verify RLS enabled/forced and role privileges.
4. Record migration evidence.

## Staging / production prerequisites

- Step 21-isolated Worker, KV, queue, workflow and DO bindings.
- Secrets configured and correct base URLs.
- Confirmed NO-BYPASSRLS runtime role.
- Smoke tests: auth, `/app` pages, API, `/mcp`, widgets, tenant isolation.

## CI/CD

See `.github/workflows/ci.yml` (test + dry-run, manual staging deploy) and `STEP21_RELEASE_AND_ROLLBACK.md`.
Production deploy is a separate owner-approved step.

## Directory listing pack (if selected later)

Needed: product name/description, logo, screenshots, MCP server URL, auth/consent pages, privacy/terms pages, support contact, category, pricing summary. Not prepared or submitted.
