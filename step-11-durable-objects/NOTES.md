# Step 11 — Per-User State with Durable Objects

Live MCP endpoint: https://learn-mcp-step-11.hashirattari73.workers.dev/mcp (deployed 2026-12-02, version `e66f7029-98e9-429e-b036-c47e99c0299c`; first deploy `f0b1661e-259a-476d-a916-af07f93fae11` after the auth-schema fix redeployed as `e66f7029...`)

## What is implemented
- `UserState` Durable Object, one per verified user: `org:<orgId>:user:<userId>` from Step 07 `tenantObjectName`.
- State: draft order (`customerId`, items, `updatedAt`), sliding-window write counter, owner binding, alarm.
- Tools: `add_to_draft`, `view_draft`, `clear_draft`, `submit_draft`.
- `submit_draft` validates the draft, writes to Neon using the existing `insertOrder` (company-scoped, RLS), then clears the draft only after the order is saved.
- Rate limit: at most 20 write-tool calls per user per minute, enforced in the Durable Object at the start of every write tool (draft tools, `create_order`, `add_policy_document`, company admin tools). Returns a clear error with seconds to retry.
- Alarm: clears a draft untouched for 24 hours and prunes old write ticks.
- `/mcp` stays stateless (`createMcpHandler`); the Worker keeps no state between requests.
- Owner check inside the object: first call binds `orgId/userId`; any later call from a different owner throws `TENANT_MISMATCH`.

## Tenant isolation
- Object name and every RPC call use the verified TenantContext only — no company/user id from tool input.
- Two users with the same user id in different companies get different objects and different data (tested).
- Existing RLS, Skills over MCP, MCP Apps widgets and Step 08 search are unchanged.

## Verification
- `npm run typecheck` — PASS.
- `npm test` — PASS: 15 files, 13 passed, 2 skipped; 69 tests, 60 passed, 9 skipped, 0 failed.
- `npm run build:widgets` — PASS (unchanged widgets).
- Covers: object routing/identity, persistence, retrieval, clear, exactly-20 concurrent writes, alarm cleanup, owner mismatch, tool registration, multi-call draft flow, invalid request, incomplete submit, cross-tenant isolation, rate-limit error.
- Live smoke tests (after final deploy): `GET /` → 200, `GET /api/auth/ok` → 200, unauth `POST /mcp` → 401, `OPTIONS /mcp` → 204 — ALL PASS.
- Claude/ChatGPT manual verification — NOT TESTED.

## Deployment (executed 2026-12-02)
- Worker: `learn-mcp-step-11` — LIVE at `https://learn-mcp-step-11.hashirattari73.workers.dev` (version `e66f7029-98e9-429e-b036-c47e99c0299c`; first deploy `f0b1661e-259a-476d-a916-af07f93fae11`).
- Final deploy includes: `new_sqlite_classes` DO migration (free-plan compatible), real D1/KV/Hyperdrive IDs, secrets `BETTER_AUTH_SECRET` / `BETTER_AUTH_URL` / `MCP_RESOURCE_URL` (via `--secrets-file`), clean handler code after debug-log removal.
- Neon: fresh project `lively-tree-23874393` (new, was hitting the 10/10 branch limit); database `neondb` owned by `stockroom_owner`; migrations `001_staging` … `009_playbook` ALL APPLIED.
- D1: `learn-mcp-step-11-auth` (`9dcf7c51-8dce-4f80-a2e2-2d1a1c4bb1c8`) — auth schema (`db/auth-schema.sql`) applied to the REMOTE database during debugging (the first `wrangler d1 execute` run missed `--remote` and hit local; fixed).
- KV: `adf79ad94cd641a789a5541e4c192c7c`; Hyperdrive: `15fe8a3843c3495d87a913cccdea1d40`.
- Secrets: `BETTER_AUTH_SECRET=6af264…cba4393` (generated), `BETTER_AUTH_URL=https://learn-mcp-step-11.hashirattari73.workers.dev`, `MCP_RESOURCE_URL=https://learn-mcp-step-11.hashirattari73.workers.dev/mcp`.
- Expected endpoint: https://learn-mcp-step-11.hashirattari73.workers.dev/mcp
- Do not touch Step 07/08/09/10 deployments.

## Manual Claude prompts (after deployment)
1. "Add customer cus_x to my draft, then add product prd_y quantity 2." — two tool calls, draft persists.
2. "Show my draft." — `view_draft` returns both lines.
3. "Submit my draft order." — order created in Neon, draft cleared.
4. "Add 25 products to my draft one at a time." — after 20 write calls, rate-limit error with retry seconds.
5. "Clear my draft." — draft removed.

## Files
Created: `src/durable-objects.ts`, `src/draft-tools.ts`, `tests/durable-objects.test.ts`, `tests/draft-tools.test.ts`, `NOTES.md`.
Modified: `wrangler.jsonc`, `package.json`, `src/index.ts`, `src/server.ts`, `src/homepage.ts`, `src/db/pg-client.ts`, `src/business-tools.ts`, `src/search-tools.ts`, `src/company-tools.ts`, `tests/tools.test.ts`, `vitest.config.ts`, `scripts/migrate.ts`, `.dev.vars.example`.
