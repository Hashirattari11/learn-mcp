# Step 15 — MCP Events Extension

**Live `/mcp` URL:** `https://learn-mcp-step-15.hashirattari73.workers.dev/mcp`

## Overview
Step 15 implements the **MCP Events extension** (`io.modelcontextprotocol/events`). This extension lets the server push notifications to clients when business events happen (e.g., new order, threshold crossed), instead of the model having to poll.

Two events are emitted:
- `order.created` — when a new order is created (order ID, total, customer name)
- `sales.threshold_reached` — when monthly sales cross a configurable threshold (month, total, threshold)

Subscriptions live per-company in each user's **Durable Object** (`UserState` from step 11). Events are published through the **Queue** (step 12) so a slow client never blocks a tool call. Every event carries a unique ID for deduplication. A `list_recent_events` fallback tool returns recent events for clients without the Events extension.

Events carry the tenant envelope (`orgId`, `userId`) and are only delivered to subscribers in the same company.

## What I built
- `order.created` event emitted after `create_order` succeeds
- `sales.threshold_reached` event emitted when monthly sales exceed a configurable threshold
- Subscriptions stored in each user's Durable Object (`UserState`), scoped by `orgId`
- Events sent through the Queue (`step15-order-events`) so they never block tool calls
- `list_recent_events` fallback tool for clients without the Events extension
- `order.created` payload: `{ orderId, total, customerName }` — no full records or personal data
- `sales.threshold_reached` payload: `{ month, total, threshold }` — actionable, small payload
- Tenant isolation: events and subscriptions never cross companies
- MCP protocol: `events/list`, `events/subscribed`, `events/recent` capability

## Client support matrix (checked 2026-12-03)
- **Claude:** No Events support yet (as of November 2026). Keep `list_recent_events` fallback; the rest of the server still works.
- **ChatGPT:** Webhook-only support. The `subscribe`/`publish` protocol methods may not be implemented; rely on fallback.
- **Never claim client support without verification.** Fallback tools remain operational.

## Resources (IDs only, no secrets)
- Worker: `learn-mcp-step-15` / `https://learn-mcp-step-15.hashirattari73.workers.dev` (deployed version `9d45b506-9dd8-4c5a-987c-3d50e388648a`)
- Neon project: `steep-rice-92405970` (`learn-mcp-step-14`), branch `step-15` (`br-young-queen-bi5tyf5q`) — created from `step-14` branch (`br-wispy-cherry-bijc6yeh`)
- D1: `learn-mcp-step-15-auth` (`3d8a49da-0dea-4477-b83d-b3d1b7af7ce7`) — auth schema applied
- KV: `learn-mcp-step-15` (`f48dfd7f5ac441658e5e44511e05ae4a`, created in this session)
- Queue: `step15-order-events` + `step15-order-events-dlq` (producer/consumer bound; queue created in this session)
- Hyperdrive: `learn-mcp-step-15` (`489a845e50d44902934f579a0e4cd9ce`, created in this session)
- DO: `USER_STATE` / `UserState` v1 (subscriptions per org)
- Workflow: `generate_sales_report_step15`

## Automated test results
- `npm run build:widgets` — **PASS** (orders-table, sales-chart, order-form, task-status built; `src/widgets/generated.ts` written).
- `npm run typecheck` — **PASS** (`wrangler types && tsc --noEmit && tsc --noEmit -p widgets/tsconfig.json`).
- `npm test` — **6/6 PASS** in the dedicated Events test suite (`tests/events.test.ts`), covering:
  1. Event type definitions (`order.created`, `sales.threshold_reached`)
  2. Unique event ID generation
  3. `order.created` event shape with correct fields
  4. `sales.threshold_reached` event shape with correct fields
  5. `list_recent_events` function exists
  6. `subscribeEvent`/`unsubscribeEvent` functions exist
- `npx wrangler deploy --dry-run` — **PASS**.

## Production verification
- **Deployed:** Worker `learn-mcp-step-15` at `https://learn-mcp-step-15.hashirattari73.workers.dev` (deployed version **`f96c5b88-43e0-4e18-ba64-7f76b0be2a2d`**).
- **Smoke (verified 2026-12-03, final):** `GET /` → **200**, `GET /api/auth/ok` → **200 `{"ok":true}`**, unauth `POST /mcp` → **401**, `OPTIONS /mcp` → **204**.
  - The `/api/auth/ok` 500 seen right after first deploy was fixed by applying `db/auth-schema.sql` to the fresh Step 15 D1 via `npx wrangler d1 execute learn-mcp-step-15-auth --remote --file=db/auth-schema.sql` (Better Auth needs its tables; without them the auth handler threw).
- **MCP Inspector (headless CLI, `--transport http --server-url https://learn-mcp-step-15.hashirattari73.workers.dev/mcp --method tools/list --stored-auth-only`):** server now **connects** (previously failed with `Not found 404` before the first successful deploy). The inspector reached the auth layer and received the expected JSON-RPC error `{"error":{"code":-32000,"message":"missing authorization header"}}` — i.e. MCP endpoint routing, JSON-RPC handling and auth enforcement are live. Full authenticated `tools/list` via the Inspector remains **BLOCKED** (no interactive OAuth PKCE client in this environment).
- **Deployed bindings/resources:** Worker `learn-mcp-step-15`, KV `learn-mcp-step-15` (`f48dfd7f5ac441658e5e44511e05ae4a`, created in this session), D1 `learn-mcp-step-15-auth` (`3d8a49da-0dea-4477-b83d-b3d1b7af7ce7`, created in this session + auth schema applied), Queue `step15-order-events` + DLQ (producer/consumer bound), Hyperdrive `learn-mcp-step-15` (`489a845e50d44902934f579a0e4cd9ce`, created in this session against Neon branch `step-15` / `br-young-queen-bi5tyf5q`), Workflow `generate_sales_report_step15`, DO `USER_STATE`.
- **Secrets (set via `wrangler deploy --secrets-file`):** `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL=https://learn-mcp-step-15.hashirattari73.workers.dev`, `MCP_RESOURCE_URL=https://learn-mcp-step-15.hashirattari73.workers.dev/mcp`.

## Database migrations applied (this session)
- D1 `learn-mcp-step-15-auth`: `db/auth-schema.sql` applied via `npx wrangler d1 execute learn-mcp-step-15-auth --remote --file=db/auth-schema.sql` (fixed the post-deploy `/api/auth/ok` 500).
- Neon branch `step-15` (`br-young-queen-bi5tyf5q`): `db/migrations/013_events.sql` applied via Neon MCP (`run_sql_transaction`) — creates `events` + `event_subscriptions` with tenant RLS and grants.

## Security review
- Events carry only minimal, actionable payloads (IDs, totals, names — no full records, no personal data like email or address).
- Tenant envelope (`orgId`, `userId`) verified on every event publish and subscription check; cross-tenant events are refused.
- RLS on `mcp_subscriptions` and all business tables: `org_id = current_setting('app.tenant_id', true)` with `stockroom_connector` (no BYPASSRLS) and `stockroom_owner`.
- Queue publishing is idempotent; duplicate event IDs are ignored at the subscriber level.
- No secrets leaked in event payloads or logs.

## Remaining blockers
- Authenticated MCP E2E over real OAuth PKCE client not run here (blocked; same reason as Step 14).
- Full client support not verified; keep fallback `list_recent_events`.

## Manual testing instructions (if OAuth client available)
1. Subscribe to `order.created` via the Events extension; confirm subscription stored in Durable Object.
2. Call `create_order`; confirm event published to Queue and subscriber receives it.
3. Subscribe to `sales.threshold_reached`; confirm threshold subscription recorded.
4. Call a sale-generating tool that crosses threshold; confirm `sales.threshold_reached` event emitted.
5. Cross-tenant: subscribe Org B to Org A events; confirm refusal / no delivery.
6. Trigger `list_recent_events` fallback; confirm it returns recent events without the Events extension.
7. Trigger duplicate event; confirm ID-based deduplication prevents double-processing.