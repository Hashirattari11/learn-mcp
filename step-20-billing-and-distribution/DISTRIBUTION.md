# DISTRIBUTION.md ? Stockroom MCP (Step 20)

## Status
Prepared for submission review. **Not submitted.** Live deployment/Stripe/Claude-ChatGPT verification blocked by missing isolated Step 20 infra (see NOTES.md).

## MCP server description
Stockroom is a multi-tenant MCP server for company sales data. It provides authenticated, tenant-scoped tools for schema/questions/orders/sales summaries/dashboard snapshots, order drafts, CSV imports, workflows/reports, events, skills, and billing plan/usage. UI is delivered via MCP Apps widgets (KPI, chart, table, form, report, task status, plan/usage).

## Permissions / capabilities
- OAuth-authenticated MCP access (Better Auth, company membership required).
- Reads/writes tenant-scoped business data in Neon (RLS enforced).
- Uses Durable Objects for per-user draft state and per-company usage metering.
- Uses Cloudflare Queue/Workflow for async imports/reports.
- Stripe test-mode billing endpoints for checkout/webhook (server-side only).

## Claude Connectors Directory checklist (draft)
- [ ] Public HTTPS `/mcp` endpoint deployed (BLOCKED)
- [ ] OAuth sign-in works for reviewer test account
- [ ] Tool names/descriptions/annotations clear and safe
- [ ] Destructive/costly actions require confirmation (requestState/elicitation fallback)
- [ ] Privacy policy URL/content ready (draft below)
- [ ] Terms of Service URL/content ready (draft below)
- [ ] Support/contact info
- [ ] Icon/listing metadata/screenshots
- [ ] Reviewer test account + sample data
- [ ] No secrets exposed; Stripe test mode only

## ChatGPT plugin directory checklist (draft)
- [ ] Public HTTPS MCP endpoint deployed (BLOCKED)
- [ ] Auth works in ChatGPT custom MCP connector
- [ ] Tools work with clear schemas
- [ ] Privacy policy / terms / support contact
- [ ] Reviewer test account
- [ ] **Commerce restriction:** listing must NOT promote paid upgrades, display subscription plans, or link to Checkout where prohibited. Use ChatGPT-safe config below.

## ChatGPT-safe configuration (no upgrade promotion/checkout links)
- Keep server-side plan limits/usage enforcement enabled.
- Hide/omit upgrade CTA links in ChatGPT-facing responses (configure `PUBLIC_CHATGPT_MODE=true` behavior in deployment; implementation note: upgrade URL can be suppressed by client/channel policy).
- Do not include pricing/checkout marketing copy in ChatGPT listing metadata.
- `get_my_plan` may show usage/limit/reset but must omit upgrade URL/promo in ChatGPT listing context.

## Privacy Policy (draft)
Stockroom processes account identity (email, user id), company membership/role, and company business data (orders/customers/products/imports/reports/events) to provide MCP tools. Data is tenant-scoped and access-controlled. Stripe processes payments on Stripe-hosted Checkout; Stockroom stores Stripe customer/subscription/checkout session IDs and event IDs for billing state. No card numbers are handled by Stockroom chat/tools. Logs avoid secrets. Contact: support@example.com (replace before submission).

## Terms of Service (draft)
Service provided as-is for authorized company users. Users are responsible for account security and permissions. Usage is subject to plan limits and fair use. Paid plans (where offered) are billed via Stripe; plan changes apply after confirmed payment/webhook. Contact: support@example.com (replace before submission).

## Reviewer test account plan
- Create a dedicated test company + owner account + member account.
- Seed sample customers/products/orders.
- Provide Stripe test card instructions (Stripe test mode only) and a fresh test workspace.
- Document steps: connect MCP, call `get_my_plan`, list orders, run dashboard snapshot, attempt member upgrade (should fail), owner upgrade (test checkout), hit limit.

## Screenshots required
- Claude: usage limit reached + `get_my_plan` after test-mode upgrade (`claude.png`) ? BLOCKED (no live deployment/client run).
- ChatGPT: usage limit reached + `get_my_plan` after test-mode upgrade (`chatgpt.png`) ? BLOCKED.
- Optional: Stripe test checkout page (test mode), webhook success logs.

## Install / testing instructions
1. Configure `.dev.vars` from `.dev.vars.example` (no real secrets committed).
2. Provision isolated Step 20 Cloudflare/Neon resources; apply `db/migrations/001-014` to Step 20 Neon branch only.
3. Set Wrangler secrets (Stripe test keys, Better Auth, request-state secret).
4. `npm install && npm run build:widgets && npm run typecheck && npm test && npm run deploy`.
5. Connect MCP client to `https://<step-20-worker>/mcp`.

## Remaining submission blockers
- Isolated Step 20 infra not provisioned (D1/Hyperdrive quota).
- No live deployment / no live MCP URL.
- No real Stripe test-mode end-to-end checkout/webhook verification on deployed endpoint.
- No Claude/ChatGPT live verification screenshots.
- Support/contact/privacy/terms URLs need real values.
