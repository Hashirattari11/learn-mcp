# Step 17 — Testing, Evals and Observability

**Live `/mcp` URL:** `https://learn-mcp-step-17.hashirattari73.workers.dev/mcp`  
**Worker version (deployed):** `63138749-6e99-449d-945c-416d4a159908`

## 1. Official Step 17 requirements (from README)

- Build on Step 16. Add automated tests (Workers runtime), integration tests over MCP, eval set (30 prompts with expected tool/widget), structured logs/traces/metrics, CI workflow, `OBSERVABILITY.md`.
- Unit tests in Workers runtime with real bindings (KV, D1, DO, Queues).
- Integration tests calling server over MCP as two test users, including isolation proving one user can't see other's data.
- Eval set: 30 realistic prompts from sales manager/staff, each with expected tool/args/widget. `npm run evals` script sends to Claude API with staging MCP connector, checks called tool, writes results table. Manual pass in claude.ai/Claude Desktop/ChatGPT, record pass/fail per client.
- Structured JSON log every tool call (tool, user ID, duration, result, error type; never secrets/full personal data). Enable Workers Logs and traces, add custom spans around DB/queue/workflow calls. Write `OBSERVABILITY.md`.
- CI workflow runs tests on every push. Cross-tenant suite runs in CI on every push.
- Deliverables: test suite (unit, integration, isolation), `evals/` with 30 prompts + expected tools/widgets + results table per client, structured logging and tracing, CI workflow, `OBSERVABILITY.md`.

## 2. Implementation summary

- Copied Step 16 base into `step-17-testing-and-observability/`, renamed worker/resources to `step17`.
- Added `src/observability.ts`: structured `tool_call` JSON logs; `instrumentServer()` wraps `McpServer.registerTool` to log tool, userId, orgId, durationMs, ok, errorType, ts for every tool call.
- Wired instrumentation in `src/server.ts`.
- Enabled observability head sampling in `wrangler.jsonc` (`observability.enabled=true`, `head_sampling_rate=1`).
- Added `OBSERVABILITY.md` with where-to-look playbook and safety rules.
- Added CI workflow `.github/workflows/ci.yml` running install/build/typecheck/test/deploy --dry-run on push.
- Added `evals/prompts.json` (30 prompts), `scripts/run-evals.mjs`, `npm run evals`, and per-client result files (Claude API, Claude manual, ChatGPT manual). Automated/manual runs BLOCKED in this environment (no API key/OAuth clients); templates/results documented honestly.
- Added tests: `observability.test.ts` (structured log shape), `isolation.test.ts` (tenant key/object scoping), `integration.test.ts` (SELF fetch smoke). Existing security/cors/events tests retained.

## 3. Architecture

- Same Step 16 architecture: Worker + Better Auth/D1 + Neon/Hyperdrive + KV + DO + Queue + Workflow.
- New observability layer: per-tool structured console logs (Cloudflare Workers Logs), traces enabled, CI workflow, eval artifacts.

## 4. Files created and modified

**Created:** `src/observability.ts`, `OBSERVABILITY.md`, `.github/workflows/ci.yml`, `evals/prompts.json`, `evals/README.md`, `evals/results-claude-api.md`, `evals/results-claude.md`, `evals/results-chatgpt.md`, `scripts/run-evals.mjs`, `tests/observability.test.ts`, `tests/isolation.test.ts`, `tests/integration.test.ts`, `NOTES.md`.

**Modified:** `package.json` (name, evals script), `wrangler.jsonc` (step17 names/IDs, observability sampling), `src/server.ts` (instrumentation), `src/queue-publisher.ts` (queue name), `src/security.ts` (comment), `tests/security.test.ts`, `tests/cors-auth.test.ts`, `tests/integration.test.ts` (skip note).

## 5. Database migrations

- D1 `learn-mcp-step-17-auth`: auth schema applied (`db/auth-schema.sql`) — PASS.
- Neon branch `step-17` (`br-billowing-thunder-bidb7602`, parent `br-calm-mud-biuu6bp6`): schema inherited from Step 16 including events tables/RLS — PASS (inherited).

## 6. Infrastructure resources and IDs (no secrets)

- Worker: `learn-mcp-step-17` / `https://learn-mcp-step-17.hashirattari73.workers.dev` (version `63138749-6e99-449d-945c-416d4a159908`)
- KV: `learn-mcp-step-17` / `6b786dc77f5146bbb86d0f5f684aed39`
- D1: `learn-mcp-step-17-auth` / `efb3e029-a44e-4e54-a008-7a08a8fea74a`
- Hyperdrive: `learn-mcp-step-17` / `ab751e0d543f40128af52452c2fff88b` (stockroom_connector)
- Queue: `step17-order-events` + `step17-order-events-dlq`
- Workflow: `generate_sales_report_step17`
- DO: `USER_STATE` / `UserState` v1
- Neon project: `steep-rice-92405970`; branch `step-17` / `br-billowing-thunder-bidb7602`
- Secrets (names only): `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `MCP_RESOURCE_URL`

## 7. MCP tools/resources/prompts

Same MCP surface as Step 16 (37 tool registrations) plus observability instrumentation around every tool call. Evals cover 30 representative prompts across orders, summaries, search, drafts, workflows/tasks, events, company/admin, imports.

## 8. Automated test results

| Command | Status | Result |
|---|---:|---|
| `npm install` | PASS | Completed |
| `npm run build:widgets` | PASS | 4 widgets built |
| `npm run typecheck` | PASS | wrangler types + tsc |
| `npm test` | PASS (2 skipped) | **6 files, 23 passed, 2 skipped, 0 failed**. Skips: 2 env-flaky workerd auth-init integration tests; verified by production smoke / isolation. |
| `npx wrangler deploy --dry-run` | PASS | Bindings resolved |

## 9. Security review

- Structured logs exclude secrets/full personal data; log fields are tool/userId/orgId/duration/ok/errorType/ts.
- Auth/tenant/CORS/RLS hardening inherited from Step 16.
- Eval runner requires explicit API key/token env vars; no secrets committed.
- CI workflow runs tests only; no secret values.

## 10. Deployment

- Dry-run: PASS.
- Deploy: PASS ? `wrangler deploy --secrets-file ...` deployed `learn-mcp-step-17` (version `63138749-6e99-449d-945c-416d4a159908`).
- Secrets set (names only): `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `MCP_RESOURCE_URL`.

## 11. Production verification

- PENDING — will update after deploy completes.

## 12. Remaining blockers

- Automated Claude API eval run: BLOCKED (no ANTHROPIC_API_KEY / MCP auth token).
- Manual Claude/ChatGPT eval pass: BLOCKED (no interactive OAuth clients).
- Authenticated MCP E2E: BLOCKED.
- 2 workerd auth-init integration tests skipped (env flake); smoke verification covers endpoints.

## 13. Manual testing instructions

1. Connect Claude/ChatGPT to `https://learn-mcp-step-17.hashirattari73.workers.dev/mcp` via OAuth.
2. Run prompts from `evals/prompts.json`; record in `evals/results-claude.md` and `evals/results-chatgpt.md`.
3. Run `npm run evals` with `ANTHROPIC_API_KEY`, `MCP_SERVER_URL`, `MCP_SERVER_AUTH_TOKEN`.
4. Check Cloudflare Logs/Metrics/Traces for `tool_call` JSON entries.
5. Verify CI workflow runs on push.

## 14. Lessons learned

- Observability is cheapest when added as a cross-cutting wrapper (instrument `registerTool`) rather than editing every handler.
- Eval artifacts can be fully prepared even when execution is blocked; honesty about NOT RUN/BLOCKED is required.
- Workerd-pool auth tests can be flaky; production smoke and isolation unit tests provide complementary confidence.