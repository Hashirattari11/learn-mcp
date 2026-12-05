# Step 21 - Remaining Blockers (2026-12-06)

## External blockers (cannot be completed by the agent in this environment)

1. **Claude / ChatGPT host verification (HIGH).** Connecting the deployed MCP server in claude.ai / Claude Desktop and ChatGPT needs an interactive authenticated session and the host UI. `/mcp` is live and returns 401 unauthenticated, but a real host connection has not been executed. No `claude.png` / `chatgpt.png` can be captured honestly yet.
2. **Stripe checkout/portal verification (HIGH).** No Stripe secret key or dashboard access is available here. Billing code, plans, webhook handling and tests are complete; live test-mode Checkout/Portal runs need the owner's test key and the webhook endpoint configured in the Stripe Dashboard.
3. **Client validation - WAIVED BY OWNER (2026-12-06).** The owner decided client validation is not required for this submission. `CLIENT.md` keeps the prepared discovery notes, proposal and acceptance tests marked PENDING; no feedback is invented and none is claimed.
4. **Demo video and project defence video (MEDIUM).** Not recordable in this environment; links are marked PENDING in `NOTES.md`.
5. **Submission form / directory listing (LOW).** Owner action; not submitted.

## Owner actions

6. **Rotate the Neon runtime password (MEDIUM) - NOT DONE.** A connection string appeared in local command output during an earlier session. The owner must rotate `stockroom_app_test` and update `DEV_NEON_URL`; the 2026-12-06 audit task explicitly prohibited changing credentials.
7. **Production deploy (LOW).** Not done by design; requires separate explicit approval. Staging is live.

## Known limitations (documented, not blockers)

8. **Auth storage deviation:** Better Auth data lives in Neon Postgres instead of D1 (CF D1 free-tier limit 10/10), under the owner's migration order. Better Auth, sessions, organizations and roles are preserved. Documented in `NOTES.md` and the migration plan.
9. **No Hyperdrive binding:** CF Hyperdrive limit reached (10); staging uses `DEV_NEON_URL` with the Neon serverless driver. RLS/tenancy unchanged.
10. **Auth tables are not RLS-protected** (Better Auth manages them); all tenant/business tables are RLS-enabled and forced.
11. **Vitest close warning:** tests pass (89 passed / 1 skipped, exit code 0 at the last run) but workerd/Miniflare file handles delay Vite shutdown (`close timed out after 10000ms`). The hanging-process reporter showed only FILEHANDLE entries with no application stack.
12. **In-app chat widget is data-backed, not an AI model** (AI Assistant page removed at the owner's request).
13. **Sales Orders exist; no CRM/customer pipeline** is claimed or faked.

## Verified working

- Staging Worker: https://learn-mcp-step-21-staging.hashirattari73.workers.dev
- `/mcp`: https://learn-mcp-step-21-staging.hashirattari73.workers.dev/mcp
- Sign-up/sign-in, org + membership provisioning, dashboard, products, stock, suppliers, purchase orders, sales orders, customers, billing page, MCP tools page.
- Tenant isolation on the live deployment with two organizations.
- Runtime DB role `stockroom_app_test`: `rolsuper=false`, `rolbypassrls=false`.
