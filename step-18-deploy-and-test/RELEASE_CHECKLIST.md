# Step 18 Release Checklist

## Pre-release
- [ ] `npm install`
- [ ] `npm run build:widgets`
- [ ] `npm run typecheck`
- [ ] `npm test` (all pass; flaky tests documented)
- [ ] `npx wrangler deploy --dry-run`
- [ ] Cross-tenant suite passes (isolation tests in CI).
- [ ] No secrets in git (`.dev.vars`, tokens, connection strings). `.dev.vars.example` only.
- [ ] Env vars/secrets set per environment (staging/prod): `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `MCP_RESOURCE_URL`.
- [ ] DB migrations applied to target env (D1 auth schema; Neon migrations as needed).
- [ ] RLS/least-privilege DB role verified.

## Staging
- [ ] Deploy to staging: `npm run deploy:staging`.
- [ ] Smoke: `GET /`, `/api/auth/ok`, unauth `POST /mcp` 401 with WWW-Authenticate, `OPTIONS /mcp` CORS, oauth metadata.
- [ ] Run cross-client manual test plan against staging.
- [ ] Run automated evals against staging: `npm run evals` with CI secrets. Block release if pass rate drops below agreed threshold.
- [ ] Check Workers Logs/Metrics/Traces for errors.

## Production release
- [ ] Manual approval recorded (PR/issue/release note).
- [ ] Deploy production: `npm run deploy:production`.
- [ ] Verify version ID and URL.
- [ ] Run smoke checks on production.
- [ ] Run cross-client manual test plan on production.
- [ ] Monitor logs/traces/metrics for 15–30 min after release.

## Rollback
- [ ] Identify bad version in Cloudflare Workers Versions/Deployments.
- [ ] Roll back to previous known-good version: `wrangler deployments list` then `wrangler rollback [version-id]` (or dashboard rollback).
- [ ] Verify smoke checks after rollback.
- [ ] Record incident, root cause, and fix-forward plan.

## Practice rollback (required by Step 18)
- [ ] Deploy a known-good version.
- [ ] Deploy a canary change (or next version).
- [ ] Perform rollback to previous version.
- [ ] Confirm `/mcp`, auth, and smoke endpoints recover.
- [ ] Record evidence in `NOTES.md`.

## Post-release watch
- Workers Logs: tool_call errors, auth failures, 5xx spikes.
- Metrics: request count, error rate, CPU time, p95.
- Traces: slow DB/queue/workflow spans.
- Queues: DLQ growth, retries.
- Workflows: failed/errored instances.
## Verification status (2026-12-03)

- **Pre-release automated checks:** PASS - build/typecheck/test/dry-run (23 passed, 2 skipped).
- **Staging deploy + smoke:** PASS - deployed, smoke verified, rollback practiced (`59658115...`).
- **Production deploy + smoke:** PASS - deployed (`6b3ae0ee...`), smoke verified.
- **Custom domain:** BLOCKED - no authorized domain/DNS.
- **GitHub CI actual run / protected env:** BLOCKED - external GitHub config/access required.
- **Automated eval gate live run:** BLOCKED - missing ANTHROPIC_API_KEY/MCP auth token.
- **Cross-client manual execution:** BLOCKED - interactive OAuth clients required.
- **Evidence:** See `STEP18_FINAL_VERIFICATION_REPORT.md`.
