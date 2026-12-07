# Step 21 - Remaining Blockers (2026-12-07, after the business-workflow rebuild)

## External / owner-dependent

1. **MCP host session (HIGH).** OAuth dynamic client registration is fixed (201) and authorize redirects to sign-in, but completing the Claude/ChatGPT connection needs an interactive browser login and consent. No `claude.png` / `chatgpt.png` yet.
2. **Stripe (PARTIAL).** A claimable test sandbox is configured (expires 2026-12-14; claim it in the Stripe Dashboard). Monthly prices, webhook endpoint and staging secrets are set. Verified: Checkout session creation and real signed webhook delivery. Remaining: complete a card payment in the browser, activate a subscription for an org, test the Customer Portal, and do not enable live payments until the account is verified.
3. **Neon credential rotation (MEDIUM).** A connection string appeared in local output in an earlier session. Owner action: rotate `stockroom_app_test` and update `DEV_NEON_URL`. Not done (explicitly out of scope in recent tasks).
4. **Demo and defence videos (MEDIUM).** Not recorded. Recording plan: `STEP21_DEMO_AND_DEFENCE.md`.
5. **Client validation.** Waived by the owner (2026-12-06).
6. **Production deployment.** Not done by design; requires separate approval.
7. **Final tag.** `step-21-done` points to `ed41ca6`; later commits exist and the tag was not force-moved.

## Incomplete product work (implementable, not blocked)

8. **Purchase-order partial receiving** (receiving records, per-item received quantities, stock-in exactly once).
9. **Returns** (customer/supplier returns recorded as stock-in only after goods arrive).
10. **Reorder suggestions** with outstanding-PO subtraction and approve/reject state.
11. **AI Assistant write actions** (preview + confirm loop); the assistant is currently read-only.
12. **Stock movement reasons** (damage, loss, return) beyond received/sold/adjustment.
13. **Product detail page** combining stock and movement history.
14. **Team administration UI** (invite/remove is available as MCP tools, not fully in the web UI).
15. **Mobile/accessibility audit** with a real browser.

## Verified working now

- Staging: https://learn-mcp-step-21-staging.hashirattari73.workers.dev
- Customer orders with manual items, state machine, reservations, shipping stock movements, history and detail view.
- Sales overview from real aggregates.
- Real AI Assistant (Workers AI) answering from tenant-scoped data, with provider abstraction and honest setup/error states.
- MCP OAuth registration + authorize; sales MCP tools registered.
- RLS forced on all tenant tables; runtime role NO-BYPASSRLS; cross-tenant access denied on live staging.
- 94 tests passed / 1 skipped, exit code 0.
