# Step 21 - Release, Environments and Rollback

## Environments

| Environment | Worker | URL | Status |
|---|---|---|---|
| Staging | `learn-mcp-step-21-staging` | https://learn-mcp-step-21-staging.hashirattari73.workers.dev | LIVE (deployed and smoke-tested) |
| Production | `learn-mcp-step-21` | not deployed | NOT DEPLOYED (requires separate explicit owner approval) |

Staging and production are separate Wrangler environments with separate Worker names. Staging is the only environment deployed in this project.

## Release checklist

1. `npm ci`
2. `npm run build:widgets`
3. `npm run typecheck`
4. `npm test` - all tests pass (89 passed / 1 skipped at the last run; the known workerd close warning may appear)
5. `npx wrangler deploy --env staging --dry-run`
6. Confirm secrets with `npx wrangler secret list --env staging` (names only, never values)
7. Deploy: `npm run deploy:staging`
8. Smoke test: landing `/`, `/sign-in`, authenticated `/app/dashboard`, `/api/app/products`, `/mcp` (401 unauthenticated), and `POST /api/stripe/webhook` (must reject unsigned bodies).
9. Record the deployed Version ID.

## CI

`.github/workflows/ci.yml` in this folder defines the test + dry-run job (and a manual staging deploy job).
GitHub only runs workflows from the repository root `.github/workflows/`, so this file must be copied there
(or run with `act`) to become active. No root workflow was modified by this project.

## Rollback

Workers keep previous versions, so a rollback is fast:

```bash
npx wrangler deployments list --env staging
npx wrangler rollback <VERSION_ID> --env staging
```

If the config changed (bindings, queues, durable objects), roll back the `wrangler.jsonc` commit too and redeploy.

Database migrations in `db/migrations/` are additive (new tables, columns, policies, functions); they never drop
customer data. If a bad migration is applied, use a Neon point-in-time restore on the Step 21 project branch
(owner action, recorded in the migration report) rather than editing production data by hand.

## Secrets

- Set: `npx wrangler secret put <NAME> --env staging`
- Delete: `npx wrangler secret delete <NAME> --env staging`
- Rotate the Neon runtime password if a connection string is ever exposed, then update `DEV_NEON_URL`.

Never commit `.dev.vars`, connection strings, API keys or webhook secrets.
