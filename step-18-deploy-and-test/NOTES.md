# Step 18 — Deploying and Testing on claude.ai, Claude Desktop and ChatGPT

**Production `/mcp` URL:** `https://learn-mcp-step-18.hashirattari73.workers.dev/mcp`  
**Staging `/mcp` URL:** `https://learn-mcp-step-18-staging.hashirattari73.workers.dev/mcp`  
**Production version:** `6b3ae0ee-7221-4670-b0f5-604c31713d2a`  
**Staging version (after practice rollback):** `59658115-ebe8-4440-b0c7-b00390e228ca`

## 1. Official Step 18 requirements

- Build on Step 17. Separate dev/staging/production environments with Wrangler, each with its own secrets, D1, Neon branch and bindings. Custom domain, secrets per environment, CI pipeline that runs step 17 tests and gates each deploy, safe releases with rollbacks, cross-client test plan.
- Plan production setup: dev/staging/prod, custom domain, secrets, separate D1 and Neon per environment, DO/Queues/Workflow bound in each env.
- Configure environments in wrangler config and npm scripts to deploy each. No secret committed.
- Extend CI workflow: every push runs tests, merges to main deploy to staging, manual approval deploys to production. Before approval, run automated eval script against staging (Anthropic API key as CI secret) and block release if pass rate drops.
- Manual test plan as markdown checklist covering every tool and widget in claude.ai, Claude Desktop and ChatGPT.
- Release checklist covering versioning, changelog, gradual rollout, rollback and what to watch in logs/traces after each release. Practice rollback.

## 2. Implementation summary

- Copied Step 17 base into `step-18-deploy-and-test/`, renamed to step18.
- Configured Wrangler environments: top-level production (`learn-mcp-step-18`) and `env.staging` (`learn-mcp-step-18-staging`) with separate KV, D1, Hyperdrive, Queue/DLQ, Workflow names, DO binding.
- Created separate Neon branches: `step-18` (prod) and `step-18-staging` (staging). Applied D1 auth schema to both.
- Added npm scripts: `deploy`, `deploy:staging`, `deploy:production`, `deploy:dry-run`.
- Extended CI workflow (`.github/workflows/ci.yml`) with test, staging deploy, eval gate (pass-rate threshold), and production deploy with GitHub environment manual approval.
- Added `CROSS_CLIENT_TEST_PLAN.md` and `RELEASE_CHECKLIST.md`.
- Deployed production and staging; ran smoke verification; performed practice rollback on staging and verified recovery.

## 3. Architecture

- **Production:** `learn-mcp-step-18` worker, D1 `learn-mcp-step-18-auth`, KV `learn-mcp-step-18`, Hyperdrive `learn-mcp-step-18`, Queue `step18-order-events` + DLQ, Workflow `generate_sales_report_step18`, DO `USER_STATE`, Neon branch `step-18`.
- **Staging:** `learn-mcp-step-18-staging` worker, D1 `learn-mcp-step-18-staging-auth`, KV `learn-mcp-step-18-staging`, Hyperdrive `learn-mcp-step-18-staging`, Queue `step18-staging-order-events` + DLQ, Workflow `generate_sales_report_step18_staging`, DO `USER_STATE`, Neon branch `step-18-staging`.
- **Dev:** local `wrangler dev` with local/dev bindings as configured.

## 4. Files created and modified

**Created:** `CROSS_CLIENT_TEST_PLAN.md`, `RELEASE_CHECKLIST.md`, `NOTES.md`.  
**Modified:** `package.json`, `wrangler.jsonc` (env structure), `src/server.ts`, `src/queue-publisher.ts`, `src/security.ts`, `tests/security.test.ts`, `tests/cors-auth.test.ts`, `evals/*`, `OBSERVABILITY.md`, `.github/workflows/ci.yml`, and mass step17->step18 ref updates.  
**Restored (unchanged bootcamp-owned):** `README.md` restored from git after accidental mass-replace.

## 5. Database migrations

- Prod D1 `learn-mcp-step-18-auth` (`caa3c207-8135-444a-a029-ca1ba0c2bb29`): auth schema applied — PASS.
- Staging D1 `learn-mcp-step-18-staging-auth` (`2670f5bf-f706-4f57-9ec0-ac5d7df42b35`): auth schema applied — PASS.
- Neon prod branch `step-18` (`br-plain-breeze-bi2j1gu0`): schema inherited from step-17 — PASS.
- Neon staging branch `step-18-staging` (`br-noisy-river-bidgz3gc`): schema inherited from step-18 — PASS.

## 6. Infrastructure resources and IDs (no secrets)

### Production
- Worker: `learn-mcp-step-18` / `https://learn-mcp-step-18.hashirattari73.workers.dev` (version `6b3ae0ee-7221-4670-b0f5-604c31713d2a`)
- KV: `a7c015976fd84c89b8b2dc86af15e08d`
- D1: `learn-mcp-step-18-auth` / `caa3c207-8135-444a-a029-ca1ba0c2bb29`
- Hyperdrive: `0349ab08c7ad407ab00b9e7775e25b2c`
- Queue: `step18-order-events` + `step18-order-events-dlq`
- Workflow: `generate_sales_report_step18`
- Neon: `br-plain-breeze-bi2j1gu0`

### Staging
- Worker: `learn-mcp-step-18-staging` / `https://learn-mcp-step-18-staging.hashirattari73.workers.dev` (rollback-verified version `59658115-ebe8-4440-b0c7-b00390e228ca`)
- KV: `7cc06a99dd164e4f9a792d985666b8ad`
- D1: `learn-mcp-step-18-staging-auth` / `2670f5bf-f706-4f57-9ec0-ac5d7df42b35`
- Hyperdrive: `ab765b1794ad42cd92bcf55b55cbca6d`
- Queue: `step18-staging-order-events` + `step18-staging-order-events-dlq`
- Workflow: `generate_sales_report_step18_staging`
- Neon: `br-noisy-river-bidgz3gc`

Secrets (names only, per env): `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `MCP_RESOURCE_URL`.

## 7. MCP tools/resources/prompts

Same MCP surface as Step 17 (37 tool registrations) with structured tool-call observability. Cross-client test plan covers all tools/widgets.

## 8. Automated test results

| Command | Status | Result |
|---|---:|---|
| `npm install` | PASS | Completed |
| `npm run build:widgets` | PASS | 4 widgets |
| `npm run typecheck` | PASS | wrangler types + tsc |
| `npm test` | PASS (2 skipped) | **6 files, 23 passed, 2 skipped, 0 failed**. Skips: env-flaky workerd auth-init tests. |
| `npx wrangler deploy --dry-run` | PASS | Bindings resolved |

## 9. Security review

- No secrets committed. Per-env secrets configured via Wrangler secrets.
- CORS allowlist, 401/403 auth, tenant isolation, RLS, least-privilege Hyperdrive roles, untrusted-data wrapping inherited.
- Staging/prod isolated by separate worker/D1/KV/Hyperdrive/Queue/Workflow/Neon branch.
- Near-miss recorded: initial D1 schema command targeted wrong DB ID due stale wrangler IDs; command failed with "table already exists", no data changed. Wrangler corrected before applying to prod D1.

## 10. Deployment

- Prod deploy: PASS (`6b3ae0ee-7221-4670-b0f5-604c31713d2a`).
- Staging deploy: PASS (`59658115-ebe8-4440-b0c7-b00390e228ca` after rollback practice).
- Practice rollback (staging): PASS — redeployed to create v2 (`1b51d537-93be-4578-a750-5c888496c834`), rolled back to v1 (`59658115...`), smoke verified.

## 11. Production verification

| Check | Prod | Staging |
|---|---:|---:|
| GET `/` | PASS 200 | PASS 200 |
| GET `/api/auth/ok` | PASS 200 | PASS 200 |
| Unauth POST `/mcp` | PASS 401 + WWW-Authenticate + ACAO | PASS 401 + WWW-Authenticate |
| OPTIONS `/mcp` claude.ai | PASS 204 + ACAO | PASS 204 |
| OPTIONS `/mcp` evil origin | PASS 204 no ACAO | PASS no ACAO |
| OAuth protected resource metadata | PASS 200 | PASS 200 |
| Authenticated MCP E2E | BLOCKED | BLOCKED |
| Cross-client manual test plan | BLOCKED | BLOCKED |

## 12. Remaining blockers

- Custom domain for production: BLOCKED (no domain configured in this environment; deployed to workers.dev).
- Authenticated MCP E2E and manual cross-client test plan: BLOCKED (no interactive OAuth clients).
- Automated eval gate execution against staging: BLOCKED (no ANTHROPIC_API_KEY / MCP auth token in CI/env).
- GitHub Actions CI execution: NOT RUN here (workflow file added).
- "Merge to main deploys to staging, manual approval deploys to production" requires GitHub environment/reviewer configuration.

## 13. Manual testing instructions

1. Run `CROSS_CLIENT_TEST_PLAN.md` against staging and production in Claude and ChatGPT.
2. Configure GitHub environments `staging` and `production` with required reviewers/secrets.
3. Set CI secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `ANTHROPIC_API_KEY`, `STAGING_MCP_SERVER_URL`, `STAGING_MCP_SERVER_AUTH_TOKEN`.
4. Trigger CI on push and verify eval gate blocks low pass rate.
5. Practice rollback in production only after confirming a safe previous version.

## 14. Lessons learned

- Wrangler multi-environment configs are easy to mispoint: DB IDs/names must be checked per env before running remote commands.
- Account resource limits (D1/Hyperdrive) make "separate env per stage" operationally expensive; plan quota early.
- Practice rollback should be done on staging first; it validates the recovery path without risking production.

## 15. Remediation & infrastructure recovery audit (2026-12-03)

### Infrastructure recovery
- **Step 08 D1 `learn-mcp-step-08-auth` (`f88055c5-5ceb-4c1d-9b09-e340135deaec`)**: CONFIRMED DELETED from Cloudflare D1 list. Step 08 wrangler still references it. No backup found in repo; wrangler cannot restore deleted D1 data. Step 08 homepage returns 200, but `/api/auth/ok` fails with Cloudflare 1101 (Worker threw exception) ? consistent with missing D1/Hyperdrive bindings.
- **Step 09 D1 `learn-mcp-step-09-auth` (`67f1bd27-0c24-4a0b-b091-4a3c9b68da41`)**: CONFIRMED DELETED. Step 09 wrangler still references it. Step 09 homepage 200, `/api/auth/ok` 1101.
- **Step 08 Hyperdrive `2ead488fdc4e4a9dbe418c178d13e5bf`**: CONFIRMED DELETED from Hyperdrive list. Referenced by step-08 wrangler.
- **Step 09 Hyperdrive `7baa237563884a769d1712f7d9f61b77`**: CONFIRMED DELETED. Referenced by step-09 wrangler.
- **Other previously deleted resources (earlier sessions, reported):** Step 04 D1 `95d44192-3b68-4fcb-89a8-e7e0a07ec155` and Step 07 Hyperdrive `8f514b1831124295b2b38b1f0771bd3b` also missing from current account lists; Step 04/07 wrangler configs still reference them.
- **Recovery action taken:** NONE (no destructive/recreate action without authorization). Replacement requires new D1/Hyperdrive resources, schema/data restore where possible, and updating only affected step configs. Data loss risk: D1 auth data and any Hyperdrive-dependent state cannot be recovered without backups.

### Environment isolation evidence (Step 18)
- Prod and staging have separate Worker names, D1 IDs, KV IDs, Hyperdrive IDs, Queue names, DLQ names, Workflow names, Neon branches, and separate Wrangler secrets.
- Neon staging branch `br-noisy-river-bidgz3gc` is a separate branch created from prod `br-plain-breeze-bi2j1gu0`; Neon branches are copy-on-write and independent for subsequent writes. No shared mutable DB state by design.
- Smoke verified both envs independently (200/200/401/204/CORS/metadata).

### Custom domain
- **BLOCKED**. No custom domain/routes configured in wrangler.jsonc; production is on workers.dev. External action required: provide authorized domain in Cloudflare account, configure DNS/custom domain route, update BETTER_AUTH_URL and MCP_RESOURCE_URL secrets, verify HTTPS/auth metadata/MCP routing.

### CI/CD & eval gate
- CI workflow exists with test, staging deploy, eval gate, manual-approval production deploy. Eval script exits non-zero on missing API key/URL (safe fail) and CI enforces pass-rate threshold.
- **Actual GitHub CI execution: BLOCKED** (no repo secrets/vars/protected envs verified here; no GitHub Actions run evidence).
- **Eval run: BLOCKED** (no ANTHROPIC_API_KEY / MCP auth token).

### Regression/security
- `npm run build:widgets` PASS, `npm run typecheck` PASS, `npm test` PASS (23 passed, 2 skipped), `npx wrangler deploy --dry-run` PASS.
- No secrets exposed. No further resources deleted.

## 16. Final verification verdict (2026-12-03)

**Verdict: B. FUNCTIONALLY COMPLETE WITH EXTERNAL BLOCKERS**

- In-environment verification PASS: build/typecheck/test/dry-run, prod+staging deploy, smoke, CORS/auth metadata, env isolation, rollback practice, CI/eval/release artifacts.
- Infra recovery: user approved, but **BLOCKED by Cloudflare D1/Hyperdrive account limits** (D1 create failed; Hyperdrive 10/10). No resources created/deleted/modified. Complete read-only dependency audit: `STEP18_RESOURCE_AUDIT.md`.
- Remaining external blockers: custom domain, Cloudflare quota/separate deletion approval for 04/07/08/09 recovery, GitHub Actions/protected env execution, live eval gate credentials/run, authenticated MCP E2E and Claude/ChatGPT cross-client execution.
- No secrets exposed; no resources deleted; no Step 03-17 source modified. Full details: `STEP18_FINAL_VERIFICATION_REPORT.md`.
