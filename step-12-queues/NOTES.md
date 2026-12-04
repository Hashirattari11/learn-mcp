# Step 12 — Background Work with Queues

**Live MCP endpoint:** NOT DEPLOYED (resources created/configured; deployment pending separate explicit approval)  
**Expected endpoint after deployment:** `https://learn-mcp-step-12.hashirattari73.workers.dev/mcp`

## Status

- Local Step 12 implementation: **complete**
- Local verification: **typecheck PASS, full test suite PASS (14 files/73 tests passed, 2 files/9 tests skipped), widget build PASS**
- Isolated Step 12 remote resources: **created**
- Step 12 config updated with real IDs: **yes**
- D1 auth schema applied (remote, Step 12 only): **yes**
- Neon migrations 001–010 applied (Step 12 Neon only): **yes**
- Secrets set: **no** (user will provide interactively)
- Worker deployment: **not performed** (awaiting separate explicit approval)
- Commit/push: **not performed**

## Isolated Step 12 resources (created)

| Resource | Name | ID / details | Notes |
|---|---|---|---|
| Cloudflare Worker (target) | `learn-mcp-step-12` | not deployed yet | `wrangler.jsonc` name set |
| Queue (producer/consumer) | `order-imports` | created | binding `ORDER_IMPORTS` |
| Queue (DLQ) | `order-imports-dlq` | created | consumer `dead_letter_queue` |
| D1 (auth) | `learn-mcp-step-12-auth` | `c6140f03-f470-4a61-9bb7-c6bfe741c524` | EEUR, auth schema applied remotely |
| KV | `learn-mcp-step-12` | `e034bc6f3c4c4bb9a437f84ada8bde6d` | binding `KV` |
| Neon project | `learn-mcp-step-12` | `wild-firefly-73639260` (aws-us-east-2) | new isolated project; do not reuse Step 10/11 |
| Neon branch | `main` | `br-weathered-truth-betvew4i` (default) | migrations 001–010 applied |
| Hyperdrive (active) | `learn-mcp-step-12-owner` | `a14c2ae0bdf540468bee6d462cd1bd2d` | points to Step 12 Neon, role `stockroom_owner` |
| Hyperdrive (unused leftover) | `learn-mcp-step-12` | `106d3b4ea6b94d4091d98ae67d0fd511` | created earlier with neondb_owner; **not used**, not deleted (no-delete boundary) |

## Migration results

### D1 (remote) — target verified before run
- Target: `learn-mcp-step-12-auth` (`c6140f03-f470-4a61-9bb7-c6bfe741c524`)
- Command: `npx wrangler d1 execute learn-mcp-step-12-auth --remote --file=db/auth-schema.sql`
- Result: **37 queries executed, 15 tables, success=true**

### Neon (Step 12 only) — target verified before run
- Target: project `wild-firefly-73639260`, branch `br-weathered-truth-betvew4i` (main), db `neondb`
- Applied in order: `001_staging.sql`..`010_imports.sql`
- Result: **001-010 applied successfully**
  - 001: 3 statements
  - 002: 3 statements
  - 003: 6 statements
  - 004: 10 statements
  - 005: 37 statements
  - 006: 5 statements
  - 007: 5 statements
  - 008: 15 statements
  - 009: 1 statement
  - 010: 12 statements
- Post-migration verification: RLS enabled+forced with 1 policy on all 15 public/staging business tables, including `imports` and `import_rows`.
- Roles/grants: `stockroom_owner` and `stockroom_connector` created; ownership/grants applied (including `imports`/`import_rows` connector SELECT/INSERT/UPDATE). Passwords were generated and not exposed.

## Configuration updates

- `wrangler.jsonc` updated with real Step 12 IDs:
  - KV `e034bc6f3c4c4bb9a437f84ada8bde6d`
  - D1 `c6140f03-f470-4a61-9bb7-c6bfe741c524`
  - Hyperdrive `a14c2ae0bdf540468bee6d462cd1bd2d`
  - Queues: producer `ORDER_IMPORTS` -> `order-imports`, consumer `order-imports`, DLQ `order-imports-dlq`
- `wrangler types` regenerated `worker-configuration.d.ts`.

## Required environment variables / secrets (before deploy)

| Name | Required for production deploy? | Purpose | Notes |
|---|---|---|---|
| `BETTER_AUTH_SECRET` | **Yes** | Better Auth secret | Long random secret; set via `wrangler secret put` |
| `BETTER_AUTH_URL` | **Yes** | Better Auth base URL | Set to deployed Worker origin, e.g. `https://learn-mcp-step-12.hashirattari73.workers.dev` |
| `MCP_RESOURCE_URL` | **Yes (recommended explicit)** | MCP OAuth resource/audience URL used by Better Auth MCP plugin | Set to `https://learn-mcp-step-12.hashirattari73.workers.dev/mcp` |
| `GOOGLE_CLIENT_ID` | **No (not used by current code)** | Google OAuth | Current `src/auth.ts` has email/password only; no Google social provider configured. Only set if you add Google provider code. |
| `GOOGLE_CLIENT_SECRET` | **No (not used by current code)** | Google OAuth | Same as above. |
| `DEV_NEON_URL` | No (local dev only) | Local/dev connector DB string | Not a Worker secret for deployed Hyperdrive path |
| `DEV_NEON_MIGRATIONS_URL` | No (local migration only) | Local migration owner DB string | Not a Worker secret |
| `TEST_EMBEDDER` / `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_API_TOKEN` | No for normal Worker deploy | Local embedder/scripts | Worker uses AI binding |

## Google OAuth redirect URI / configuration check

- **Current codebase:** `src/auth.ts` configures Better Auth with `emailAndPassword` + `mcp` + `jwt` + `organization`; **no Google social provider is configured**. There is no `GOOGLE_CLIENT_ID/SECRET` usage in code.
- **Therefore:** Google OAuth redirect URI is **N/A for current code**. If/when Google provider is added, Better Auth callback would typically be: `https://learn-mcp-step-12.hashirattari73.workers.dev/api/auth/callback/google` (verify exact Better Auth provider path at implementation time).
- **MCP OAuth:** handled by Better Auth MCP plugin at `/api/auth/*` and MCP endpoint `/mcp`; `MCP_RESOURCE_URL` must match deployed `/mcp`.

## Remaining deployment requirements (separate explicit approval required)

1. Set required secrets on Step 12 Worker (interactive, no values exposed):
   - `BETTER_AUTH_SECRET`
   - `BETTER_AUTH_URL=https://learn-mcp-step-12.hashirattari73.workers.dev`
   - `MCP_RESOURCE_URL=https://learn-mcp-step-12.hashirattari73.workers.dev/mcp`
2. Confirm whether any Google OAuth code/config change is desired (currently not configured).
3. Run `npm run deploy` (explicit approval required).
4. Post-deploy smoke: `GET /`, `GET /api/auth/ok`, unauth `POST /mcp` 401, auth sign-in, MCP tools/list includes 21 tools, `bulk_import_orders`/`get_import_status` flow, queue processing/DLQ behavior.
5. Optional cleanup later (with approval): unused Hyperdrive `106d3b4ea6b94d4091d98ae67d0fd511`.

## Safety compliance

- Did not modify Steps 3–11.
- Did not reuse Step 10/11 databases/secrets/infrastructure.
- Did not delete any resource.
- Did not deploy Worker.
- Did not commit/push.
- Remote migrations applied only to new Step 12 D1 and new Step 12 Neon project/branch after target verification.
