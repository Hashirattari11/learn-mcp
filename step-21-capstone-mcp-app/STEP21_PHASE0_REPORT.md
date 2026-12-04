# STEP21 Phase 0 Report (Scaffold)

## Scope
Phase 0 only (scaffold/cleanup). No Phase 2+ features. No remote infra.

## What was done
- Copied reusable Step 20 architecture into `step-21-capstone-mcp-app/` (excluded README, NOTES, node_modules, .wrangler, dist, .dev.vars, Step 19/20 report files, generated temp).
- Preserved Step 21 README and audit docs created during audit.
- Renamed package to `learn-mcp-step-21`.
- Updated `wrangler.jsonc` names/placeholders to Step 21 (`learn-mcp-step-21`, `step21-order-events`, `stockroom-step21-inventory-report`, `REPLACE_WITH_STEP21_*`).
- Updated server name string in `src/server.ts` to Step 21 identity.
- Replaced Step 20 sales migration set with Step 21 inventory Phase 1 migrations (`001_base.sql`, `002_inventory_3nf.sql`, `003_seed_two_companies.sql`) because Step 21 is a new product/New Neon project-branch baseline.
- Kept reusable auth/tenant/security/widget/test/DO/queue/workflow patterns.

## What was intentionally not removed yet
- Sales-domain tool implementations from Step 20 remain in source as skeleton code (Phase 2 will replace with inventory domain tools). They do not conflict with Phase 1 DB deliverables.
- Existing Step 20 tests remain (still passing).

## Files created/changed (Phase 0)
- Copied Step 20 code/config/tests/widgets/scripts/src/db (except excluded items).
- Changed: `package.json`, `wrangler.jsonc`, `src/server.ts`, `db/migrations/*` (replaced with 001-003).

## Safety
- Steps 03–20 not modified.
- No remote resources created/modified/deleted.
- No secrets added.

## Verdict
**PHASE 0 COMPLETE (local scaffold).**