# Step 18 Screenshot Evidence Guide

**Purpose:** Capture verifiable screenshot evidence for Step 18 without fabricating results or exposing secrets.  
**Scope:** Read-only documentation guide. Do not modify deployments or infrastructure while collecting evidence.

## Redaction / safety rules (apply to every screenshot)

- **Do not expose:** secrets, tokens, API keys, Bearer tokens, cookies, `.dev.vars` values, connection strings, passwords, private emails, or personal information.
- **Redact if visible:** Cloudflare account IDs, Neon connection strings, private dashboard URLs with sensitive query params, session cookies, IP addresses you consider private.
- **Safe to show when needed:** Worker names, deployment version IDs, public worker URLs, HTTP status codes, sanitized resource names/IDs if your submission policy allows; otherwise blur/redact IDs consistently.
- **Do not fabricate:** only capture screenshots from commands/pages you actually ran/opened. If a check is BLOCKED, capture the blocker evidence (e.g., missing credential error message with secrets redacted) rather than claiming PASS.

## Capture settings

- Use a readable terminal font and full command line visible.
- Include date/time in OS clock or terminal prompt where possible.
- Prefer PNG screenshots.
- Save files in `step-18-deploy-and-test/evidence/` (or your chosen evidence folder) using the filenames below.
- After capture, add a short entry in `NOTES.md` linking filename to result (PASS/FAIL/BLOCKED/NOT RUN).

---

## 1) Production deployment

| Screenshot filename | Exact page or terminal command | What must be visible | Expected evidence | Suggested documentation caption |
|---|---|---|---|---|
| `18-prod-deploy-command.png` | Terminal in `step-18-deploy-and-test`: `npm run deploy:production` (or `npm run build:widgets && wrangler deploy`) | Command, working directory/path context, deploy completion, production Worker URL, Version ID | Successful production deploy; Version ID shown; no secrets printed | "Production deployment command completed for `learn-mcp-step-18` with deployed Worker URL and version ID (secrets redacted)." |
| `18-prod-deployments-list.png` | Terminal in `step-18-deploy-and-test`: `npx wrangler deployments list --name learn-mcp-step-18` | Worker name, latest deployment, active Version ID, timestamp/author fields (redact personal email if needed) | Latest production version matches deployed version | "Wrangler deployments list showing active production version for `learn-mcp-step-18`." |
| `18-prod-worker-dashboard.png` | Cloudflare Dashboard: Workers & Pages > `learn-mcp-step-18` > Deployments/Overview | Worker name, environment/production status, latest deployment version, public `workers.dev` URL; redact account ID/personal info | Dashboard confirms production worker and active deployment | "Cloudflare dashboard view confirming production Worker deployment (account identifiers redacted)." |

## 2) Staging deployment

| Screenshot filename | Exact page or terminal command | What must be visible | Expected evidence | Suggested documentation caption |
|---|---|---|---|---|
| `18-staging-deploy-command.png` | Terminal in `step-18-deploy-and-test`: `npm run deploy:staging` (or `npm run build:widgets && wrangler deploy --env staging`) | Command, staging env flag, deploy completion, staging Worker URL, Version ID | Successful staging deploy to `learn-mcp-step-18-staging` | "Staging deployment command completed for `learn-mcp-step-18-staging` with version ID." |
| `18-staging-deployments-list.png` | Terminal: `npx wrangler deployments list --env staging --name learn-mcp-step-18-staging` (run from `step-18-deploy-and-test`) | Staging worker name, latest/active version, rollback history if present | Staging deployment history visible; active version identifiable | "Wrangler staging deployments list showing active staging version and deployment history." |
| `18-staging-worker-dashboard.png` | Cloudflare Dashboard: Workers & Pages > `learn-mcp-step-18-staging` | Staging worker name, active version, `workers.dev` URL; redact account/personal info | Dashboard confirms staging worker deployment | "Cloudflare dashboard view confirming staging Worker deployment (account identifiers redacted)." |

## 3) Staging rollback

| Screenshot filename | Exact page or terminal command | What must be visible | Expected evidence | Suggested documentation caption |
|---|---|---|---|---|
| `18-staging-rollback-command.png` | Terminal in `step-18-deploy-and-test`: `npx wrangler rollback <previous-version-id> --env staging --name learn-mcp-step-18-staging` | Rollback command, target version ID, confirmation/prompt outcome, success message | Rollback command executed and accepted | "Staging rollback command targeting a previous known-good version ID." |
| `18-staging-rollback-deployments.png` | Terminal: `npx wrangler deployments list --env staging --name learn-mcp-step-18-staging` | Post-rollback active version is the intended previous version; rollback entry visible | Active staging version matches rolled-back version | "Staging deployments list after rollback showing previous version restored to 100% traffic." |
| `18-staging-post-rollback-smoke.png` | Terminal: `node -e "..."` smoke script or `curl`/PowerShell checks against staging for `/`, `/api/auth/ok`, unauth `/mcp` | Staging base URL, endpoints checked, HTTP 200/200/401 results | Staging healthy after rollback | "Post-rollback staging smoke checks confirming service health and MCP auth challenge." |

## 4) Build, typecheck and test results

| Screenshot filename | Exact page or terminal command | What must be visible | Expected evidence | Suggested documentation caption |
|---|---|---|---|---|
| `18-build-widgets.png` | Terminal in `step-18-deploy-and-test`: `npm run build:widgets` | Command, exit success, widget build output/summary | Widget build completes successfully | "Step 18 widget build completed successfully." |
| `18-typecheck.png` | Terminal: `npm run typecheck` | Command, `wrangler types`/tsc completion, no type errors, exit success | Typecheck passes | "Step 18 TypeScript/type generation checks passed." |
| `18-test-results.png` | Terminal: `npm test` | Command, final Vitest summary: files passed, tests passed/skipped/failed, duration | Actual test outcome visible; do not edit summary | "Vitest results for Step 18 showing actual pass/skip/fail counts." |
| `18-dry-run.png` | Terminal: `npx wrangler deploy --dry-run` | Command, bindings summary, dry-run completion | Dry-run succeeds with expected bindings | "Wrangler production dry-run completed successfully with expected bindings." |

## 5) Production and staging health checks

| Screenshot filename | Exact page or terminal command | What must be visible | Expected evidence | Suggested documentation caption |
|---|---|---|---|---|
| `18-prod-health.png` | Terminal: run smoke checks against `https://learn-mcp-step-18.hashirattari73.workers.dev` for `/`, `/api/auth/ok`, `/.well-known/oauth-protected-resource/mcp` | Production URL, endpoint paths, status codes/bodies (sanitized) | 200 responses for health/metadata endpoints | "Production health and OAuth metadata endpoints returning expected 200 responses." |
| `18-staging-health.png` | Terminal: same smoke checks against `https://learn-mcp-step-18-staging.hashirattari73.workers.dev` | Staging URL, endpoint paths, status codes/bodies | 200 responses for staging health/metadata endpoints | "Staging health and OAuth metadata endpoints returning expected 200 responses." |
| `18-prod-options-cors.png` | Terminal: `curl -i -X OPTIONS https://learn-mcp-step-18.hashirattari73.workers.dev/mcp -H "Origin: https://claude.ai"` and a negative origin check `https://evil.example` | Origins tested, 204/response status, `Access-Control-Allow-Origin` only for allowed origin | CORS allowlist behavior visible | "Production CORS preflight allows approved origin and does not echo unapproved origin." |
| `18-staging-options-cors.png` | Terminal: same OPTIONS checks against staging `/mcp` | Staging URL, allowed/disallowed origin results | Staging CORS behavior matches expected policy | "Staging CORS preflight behavior for allowed and disallowed origins." |

## 6) MCP authentication challenge

| Screenshot filename | Exact page or terminal command | What must be visible | Expected evidence | Suggested documentation caption |
|---|---|---|---|---|
| `18-prod-mcp-401.png` | Terminal: `curl -i -X POST https://learn-mcp-step-18.hashirattari73.workers.dev/mcp -H "Content-Type: application/json" -H "Origin: https://claude.ai" --data '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"smoke","version":"0"}}}'` | 401 status, `WWW-Authenticate` header with `resource_metadata`, no auth token leaked | Unauthenticated MCP request correctly challenged | "Production unauthenticated MCP initialize request returns 401 with WWW-Authenticate challenge." |
| `18-staging-mcp-401.png` | Same command against staging `/mcp` | 401 status, `WWW-Authenticate` header, staging URL | Staging unauthenticated MCP request correctly challenged | "Staging unauthenticated MCP initialize request returns 401 with WWW-Authenticate challenge." |
| `18-oauth-protected-metadata.png` | Browser or terminal: `curl -i https://learn-mcp-step-18.hashirattari73.workers.dev/.well-known/oauth-protected-resource/mcp` (and staging if desired) | 200 status, metadata JSON fields (resource/authorization servers); redact anything sensitive if present | OAuth protected resource metadata is exposed correctly | "OAuth protected resource metadata endpoint response for MCP resource discovery." |

## 7) Separate production/staging infrastructure

| Screenshot filename | Exact page or terminal command | What must be visible | Expected evidence | Suggested documentation caption |
|---|---|---|---|---|
| `18-wrangler-env-config.png` | Editor/terminal showing `step-18-deploy-and-test/wrangler.jsonc` sections for top-level prod and `env.staging` (redact IDs if policy requires) | Separate worker names, D1/KV/Hyperdrive/Queue/Workflow bindings or names per env | Config shows isolated prod/staging resources | "Wrangler config showing separate production and staging bindings/resources." |
| `18-d1-list.png` | Terminal: `npx wrangler d1 list` | `learn-mcp-step-18-auth` and `learn-mcp-step-18-staging-auth` entries; redact account-specific columns if required | Separate D1 databases exist for prod and staging | "Cloudflare D1 list showing separate Step 18 production and staging auth databases." |
| `18-hyperdrive-list.png` | Terminal: `npx wrangler hyperdrive list` | `learn-mcp-step-18` and `learn-mcp-step-18-staging` configs; redact connection details if shown | Separate Hyperdrive configs exist for prod and staging | "Cloudflare Hyperdrive list showing separate Step 18 production and staging configs." |
| `18-queues-or-resources.png` | Cloudflare Dashboard pages for Queues/Workflows/KV, or Wrangler commands/output used for evidence | Separate queue/workflow/KV names for staging/prod; redact IDs/account info | Non-DB resources also isolated | "Cloudflare resource view showing separate Step 18 staging and production queues/workflows/KV." |

## 8) Final verification and resource audit reports

| Screenshot filename | Exact page or terminal command | What must be visible | Expected evidence | Suggested documentation caption |
|---|---|---|---|---|
| `18-final-verification-report.png` | Editor/Markdown preview of `step-18-deploy-and-test/STEP18_FINAL_VERIFICATION_REPORT.md` (top section + verdict) | Report title, date, verdict `B. FUNCTIONALLY COMPLETE WITH EXTERNAL BLOCKERS`, PASS/BLOCKED summary | Final report exists and reflects actual state | "Step 18 final verification report showing verdict and evidence-based PASS/BLOCKED status." |
| `18-resource-audit-report.png` | Editor/Markdown preview of `step-18-deploy-and-test/STEP18_RESOURCE_AUDIT.md` | Audit scope, read-only note, D1/Hyperdrive inventory, missing-resource section | Resource audit exists and is read-only/factual | "Step 18 resource utilization/dependency audit report (read-only, no destructive actions taken)." |
| `18-post-step18-health-audit.png` | Editor/Markdown preview of `STOCKROOM_POST_STEP18_HEALTH_AUDIT.md` | Executive summary, 10–17/18 health, 04/07/08/09 failures, recommendation on Step 19 readiness | Post-Step 18 health audit exists with accurate statuses | "Post-Step 18 Stockroom health audit summarizing verified health, failures, and Step 19 readiness recommendation." |
| `18-notes-evidence-index.png` | Editor/Markdown preview of `step-18-deploy-and-test/NOTES.md` evidence/verification sections | Versions, URLs, test results, blockers, references to evidence files/reports | NOTES aligns with captured evidence | "Step 18 NOTES.md evidence index referencing deployment, smoke, test, and audit artifacts." |

---

## Suggested capture order

1. Build/typecheck/test/dry-run (Section 4).  
2. Staging deploy/list/rollback/smoke (Sections 2, 3, 5, 6).  
3. Production deploy/list/smoke/CORS/auth challenge (Sections 1, 5, 6).  
4. Infrastructure isolation views (Section 7).  
5. Final reports/NOTES (Section 8).

## Evidence integrity checklist

- [ ] Every screenshot corresponds to a real command/page you executed/opened.
- [ ] No secrets/tokens/cookies/connection strings/personal info visible.
- [ ] Account IDs and sensitive dashboard metadata redacted where needed.
- [ ] Filenames match this guide.
- [ ] PASS/FAIL/BLOCKED/NOT RUN labels in captions match actual outcomes.
- [ ] Report screenshots match the current committed/local report content.