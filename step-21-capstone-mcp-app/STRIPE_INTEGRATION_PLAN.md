# Stripe Integration Plan — Stockroom

Context: Stripe products needed are **Billing**, **Payments** and **Connect**. Build order chosen:
**Payments first**, then Billing, then Connect (platform fees only). Monthly subscriptions only.

> The `stripe_implementation_planner` MCP tool was not available in this environment, so this plan
> was written directly from the project context and Stripe best practices.

## 1. Payments (one-off) — implemented

Use case: collect payment for an existing Stockroom sales order.

- Stripe Checkout in `payment` mode, created server-side for the signed-in organization.
- The amount comes from the database (`sales_order_items` total), never from the browser.
- The order is marked `paid` only from a verified `checkout.session.completed` webhook where
  `amount_total` and `currency` match the stored session record.
- Payment state lives on `sales_orders` (`payment_status`, session/PaymentIntent IDs, `paid_at`)
  plus `payment_checkout_sessions` (RLS enabled and forced).
- Recommended Stripe settings: automatic payment methods, hosted Checkout (PCI scope stays with Stripe).

Next when the API key is available:
1. `npm run stripe:setup` (test mode) and set `STRIPE_SECRET_KEY`.
2. `stripe listen --forward-to localhost:8787/api/stripe/webhook` for local events.
3. Pay a confirmed sales order in the deployed app with test card `4242 4242 4242 4242`.

## 2. Billing (monthly subscriptions) — implemented

- Plans: Free Beta $0, Starter $19, Growth $49, Business $99. Monthly only, no annual.
- Stripe Checkout in `subscription` mode; Customer Portal for cancellation/plan changes.
- Webhooks are the source of truth (`company_billing` mirrors verified events).
- No paid access from a success redirect alone.

Next: create the three monthly prices, enable the Customer Portal, register the webhook.

## 3. Connect (platform fees only) — planned

Interpretation: the platform processes payments for connected accounts and keeps an
application fee. Recommended shape:

1. **Accounts:** create Express connected accounts (`/v1/accounts`, type `express`) for the
   parties that receive money; onboard with Account Links. Stripe hosts KYC/identity.
2. **Charges:** create the payment on the platform account with
   `transfer_data[destination]=acct_...` (destination charge) and
   `application_fee_amount=<platform fee>`.
3. **Fees:** compute the fee server-side (basis points from the plan or a fixed fee), never from
   the client. Record fee, transfer and account IDs in the tenant database.
4. **Webhooks:** `account.updated` (KYC status), `payment_intent.succeeded`,
   `transfer.created`, `payout.*`.
5. **Compliance:** the platform must be approved for Connect; connected accounts complete their
   own requirements. Country, identity and age requirements are never bypassed.

Prerequisites before building Connect: a Stripe account approved for Connect, the platform fee
rule, and which party (supplier, merchant, tenant) receives funds.

## Security rules (all three products)

- Secret keys only in Worker secrets / gitignored `.dev.vars`; never in source or the browser.
- Webhook signatures verified; event IDs deduplicated; stale events ignored.
- Organization resolved from stored Stripe IDs, never from event metadata or client input.
- Prices, plans, amounts and fees validated server-side.
- Every billing table is tenant-scoped with RLS; runtime role is NO-BYPASSRLS.
- Test mode until the Stripe account is verified and live payments are explicitly authorized.

## Local setup

```bash
npm install -g @stripe/cli      # done
stripe --version               # 1.56.0
stripe agent setup             # ran; no supported AI client detected in this environment
```

Add the test key to `step-21-capstone-mcp-app/.dev.vars`:

```text
STRIPE_SECRET_KEY=sk_test_...
STRIPE_API_KEY=sk_test_...      # same key, for the Stripe CLI
```

Then: `npm run stripe:setup`, `npm run stripe:verify`.
