# Step 21 — Stripe Monthly Subscription Billing

Staging: https://learn-mcp-step-21-staging.hashirattari73.workers.dev

## Plans (monthly only, exact)

| Plan | Price | Billing | MCP call limit |
|---|---:|---|---:|
| Free Beta | $0 | Free | 200 / month |
| Starter | $19 | Monthly | 5,000 / month |
| Growth | $49 | Monthly | 25,000 / month |
| Business | $99 | Monthly | 100,000 / month |

No annual prices exist in code or configuration.

## Stripe products and price IDs

**Status: not created in this environment.** There is no Stripe secret key or Stripe tool
access in this build environment, so no products/prices could be created or verified against
the Stripe API. Nothing was faked: the app treats billing as unconfigured until real IDs exist.

To create them (test mode first), from `step-21-capstone-mcp-app`:

```bash
STRIPE_SECRET_KEY=sk_test_... npm run stripe:setup
```

This creates/reuses three monthly USD recurring prices (`stockroom_starter_monthly`,
`stockroom_growth_monthly`, `stockroom_business_monthly`) and prints:

```text
STRIPE_PRICE_STARTER=price_...
STRIPE_PRICE_GROWTH=price_...
STRIPE_PRICE_BUSINESS=price_...
```

Then set the Worker secrets (never commit them):

```bash
npx wrangler secret put STRIPE_SECRET_KEY --env staging
npx wrangler secret put STRIPE_WEBHOOK_SECRET --env staging
npx wrangler secret put STRIPE_PRICE_STARTER --env staging
npx wrangler secret put STRIPE_PRICE_GROWTH --env staging
npx wrangler secret put STRIPE_PRICE_BUSINESS --env staging
```

Verify the configured prices are exactly monthly and correctly priced:

```bash
STRIPE_SECRET_KEY=sk_test_... STRIPE_PRICE_STARTER=... STRIPE_PRICE_GROWTH=... STRIPE_PRICE_BUSINESS=... npm run stripe:verify
```

## Payments (one-off) for sales orders

- `POST /api/app/sales-orders/:id/pay` creates a Stripe Checkout Session in `payment` mode.
- The amount is the database total of the sales order (`sales_order_items`), never a client value.
- Migration `006_sales_order_payments.sql`: `sales_orders.payment_status`,
  `stripe_checkout_session_id`, `stripe_payment_intent_id`, `paid_at`, plus
  `payment_checkout_sessions` (RLS enabled and forced) and a narrow
  `payment_checkout_lookup` function for the webhook path.
- `checkout.session.completed` marks the order paid only when the verified session's
  `amount_total` and `currency` match the stored record.
- Orders UI shows a Payment badge and a "Collect payment" action.

## Checkout flow

- `POST /api/app/billing/checkout` with `{ "plan": "starter|growth|business" }`.
- Admin/owner only; the plan is validated server-side.
- The Stripe Price ID always comes from Worker secrets, never from the request body.
- Subscription mode, monthly price, `metadata.orgId` / `subscription_data.metadata.orgId`
  from the authenticated tenant context (never client input).
- Success/cancel URLs return to `/app/billing`; success alone never grants a plan.
- Reuses the organization's stored Stripe customer when one exists.

## Webhook

`POST /api/stripe/webhook`, HMAC-SHA256 signature verification with the `stripe-signature`
header and timestamp tolerance.

Handled events:

- `checkout.session.completed`, `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`, `checkout.session.expired`
- `customer.subscription.created` / `updated` / `deleted`
- `invoice.paid`, `invoice.payment_failed`

Event idempotency is enforced in `stripe_events`; out-of-order older events are ignored.
The organization is resolved only from server-stored Stripe IDs (checkout session /
customer / subscription), never from event metadata.

## Customer Portal

`POST /api/app/billing/portal` creates a Stripe Customer Portal session for the
organization's stored customer (admin/owner only), returning to `/app/billing`.
The "Manage subscription" button appears only when a Stripe customer exists.
Requires the Stripe Portal to be enabled in the Stripe Dashboard.

## Database

Migration `db/migrations/005_billing.sql`, applied to the Step 21 Neon project:

- `company_billing` (plan, status, Stripe customer/subscription/price IDs, period, limit, cancel flag)
- `billing_checkout_sessions`
- `stripe_events` (webhook idempotency)
- `billing_audit`

All four tables have RLS enabled and forced with tenant policies on
`current_setting('app.tenant_id', true)`. Cross-tenant webhook lookups use narrow
`SECURITY DEFINER` functions that expose only the org mapping. Runtime role remains
`stockroom_app_test` (NO-BYPASSRLS, non-superuser).

## Entitlement enforcement

- Effective paid plan requires a paid plan **and** an active/trialing subscription
  mirrored from verified webhooks; `past_due`, `canceled`, `unpaid`, `incomplete` fall back
  to Free Beta.
- MCP tool calls are metered per organization (Durable Object) against the plan limit.
- Plan changes are only applied from verified Stripe webhook events.

## Verification performed

- `npm run typecheck`: pass.
- Test suite: **89 passed, 1 skipped** (15 files), including billing and payments tests:
  exact plan prices, price-ID mapping, active-only entitlements, signature verification,
  unsigned rejection, metadata cannot select an organization, duplicate events,
  server-side price selection, non-admin refusal, unconfigured price refusal,
  subscription state storage under tenant context, billing page content,
  DB-sourced payment amounts, membership refusal, paid-only-on-webhook, amount mismatch
  rejection.
- Live staging checks:
  - `/app/billing` renders (HTTP 200) with all four plans and Billing navigation.
  - `/api/app/billing` returns the tenant's real plan data.
  - Checkout without Stripe configuration returns `BILLING_NOT_CONFIGURED`, no plan change.
  - Portal without a Stripe customer returns `NO_SUBSCRIPTION`.
  - Webhook with a temporary test secret: unsigned request rejected (400); signed
    checkout event processed but **did not grant a plan**; duplicate ignored;
    subscription update/delete processed. The temporary secret was removed afterwards.

## Stripe configuration status (2026-12-07)

- Stripe CLI installed (`@stripe/cli` 1.56.0). The browser device login needed the account password, so a **claimable test sandbox** was provisioned with `stripe sandboxes create --from-git` (expires 2026-12-14; claim it in the Stripe Dashboard before then).
- Three monthly USD prices created in the sandbox: Starter $19, Growth $49, Business $99 (price IDs are configured in the Worker secrets).
- Webhook endpoint created for `https://learn-mcp-step-21-staging.hashirattari73.workers.dev/api/stripe/webhook` with 9 events (checkout completed/failed/expired, subscription created/updated/deleted, invoice paid/payment failed).
- Staging Worker secrets set: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_STARTER`, `STRIPE_PRICE_GROWTH`, `STRIPE_PRICE_BUSINESS` (values never printed).
- Verified live: billing API reports Stripe configured and all paid plans available; `POST /api/app/billing/checkout` created a real Checkout Session (`cs_test_...`, host `checkout.stripe.com`); real Stripe-signed webhook events (`customer.subscription.created`, `invoice.paid`) were received, signature-verified and processed.
- Still not verified: completing a card payment in the browser, activating a subscription for a specific organization, and the Customer Portal (needs an existing Stripe customer). Live payments remain disabled.

## Remaining external requirements

- Stripe account access (test-mode secret key) to create the products/prices and test a
  real Checkout, Portal and webhook delivery.
- Stripe Dashboard: enable the Customer Portal and add the webhook endpoint
  `https://learn-mcp-step-21-staging.hashirattari73.workers.dev/api/stripe/webhook`.
- Live payments stay disabled until the Stripe account is eligible, verified and
  authorized for this business. Country, identity and age requirements are never bypassed.
