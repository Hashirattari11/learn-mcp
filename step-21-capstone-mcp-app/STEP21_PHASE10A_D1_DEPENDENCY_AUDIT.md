# STEP21 Phase 10A D1 Dependency Audit

Date: 2026-12-04

## Conclusion
**D1 is REQUIRED** for Step 21 current architecture.

## Evidence (code references)
- `src/auth.ts`: Better Auth configured with `database: env.DB` (D1). Auth tables/sessions/orgs live in D1.
- `src/tenant.ts`: `resolveTenant(db: D1Database, userId)` reads `member` table from D1.
- `src/app-handler.ts`: uses D1 for tenant resolution and workspace name lookup.
- `src/app-api.ts`: uses D1 for tenant resolution.
- `src/index.ts`: MCP auth/session path resolves tenant from D1.
- `src/workflows.ts`, `src/tasks.ts`, `src/queue-consumer.ts`, `src/company-tools.ts`, `src/events-tools.ts`, `src/billing.ts`, `src/db/pg-client.ts`: typed/used D1 binding (`DB`).
- `wrangler.jsonc`: D1 binding required for both default and staging.

## Classification
| Dependency | Classification | Notes |
|---|---|---|
| Better Auth storage (`env.DB`) | Required | Core auth/session/org storage |
| Tenant membership/role resolution | Required | Authorization/tenant isolation depends on it |
| Workspace/org name lookup | Required (UI) | Reads org table |
| Workflow/task/queue role checks | Required | Uses DB for member role checks |
| Billing/company tools | Present/optional feature area | Still references DB type/binding |

## Replacement assessment
- Neon/Postgres as Better Auth DB: theoretically possible in Better Auth, but would be a **major auth architecture/migration change** (schema migration to Postgres, adapter/config changes, data migration, retest). Not safe without dedicated migration phase and evidence.
- Removing D1 binding: would break auth, tenant resolution, and protected app/MCP.
- Reuse existing Step 21 D1: none exists.
- Reuse other steps' D1: forbidden.

## Free-tier blocker
Cloudflare account has reached max D1 databases on free tier. `wrangler d1 create stockroom-step21-staging-db` failed with max-databases error. No paid upgrade authorized.
