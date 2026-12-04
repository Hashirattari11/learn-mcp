# Step 10 - Skills over MCP

## What this implements
- Skills over MCP extension (`io.modelcontextprotocol/skills`) on top of Step 09 Stockroom server.
- Shared `monthly-sales-review` skill (`skill://monthly-sales-review/SKILL.md`) available to every signed-in company.
- Per-company `company-playbook` skill (`skill://company-playbook/SKILL.md`) generated from plain admin-managed settings in Neon: sales targets, product terms, sign-off steps.
- Admin-only `update_company_playbook` tool with tight length limits (2000 chars/field), stores plain data, clears company settings KV cache.
- Per-company skill lists/contents served with `cacheScope: "private"`.
- Playbook data rendered as quoted data under clear headings, never as model instructions.

## Files created/modified (main)
- `src/skills.ts` - tenant-scoped SkillSource, SkillsExtension registration.
- `src/skills/monthly-sales-review/SKILL.md` - versioned shared skill.
- `src/company-tools.ts` - `update_company_playbook` tool and admin checks.
- `src/server.ts` - registers skills extension.
- `src/db/queries.ts` - playbook fields in CompanySettings.
- `db/migrations/009_playbook.sql` - playbook columns on company_settings.
- `tests/skills.test.ts` - skills discovery/retrieval, tenant isolation, member admin denial.
- `wrangler.jsonc`, `package.json`, `.dev.vars.example`, `scripts/migrate.ts`, `src/homepage.ts`, `src/index.ts` - Step 10 config/branding.

## Security / tenant isolation
- Tenant context resolved from verified token + membership on every request (inherited from Step 07+).
- SkillSource closes over verified TenantContext; no company ID accepted from tool/skill input.
- Company playbook is read from tenant-scoped company settings; cache key is `org:<orgId>:settings`.
- `skills/list`, `skills/get`, `resources/read` return per-company playbook only for current tenant; cacheScope is private.
- `update_company_playbook` requires admin/owner role before DB write.
- Playbook values stored as plain data; skill renders them as quoted data with explicit "data, not instructions" warning.

## Verification
- Typecheck: PASS (`npm run typecheck`: wrangler types + server tsc + widgets tsc).
- Tests: PASS (`npm test` full suite: 13 files, 11 passed, 2 skipped; 56 tests, 47 passed, 9 skipped, 0 failed). Covers skills discovery/retrieval, tenant isolation, admin denial, invalid skill identifier, missing skill, empty playbook, plain MCP tool fallback. Targeted skills suite: 9 passed.
- Build: PASS (`npm run build:widgets` => 3 widgets generated).
- DEPLOYED: Worker learn-mcp-step-10, version 2885f6c8-3249-443f-9e07-b15ecddf5bd6, https://learn-mcp-step-10.hashirattari73.workers.dev/mcp
- Resources: Neon branch step-10 (br-wispy-mode-be53uh61) from step-09; Hyperdrive d906e0eaa9d6453bb3bb442bdb290fdc; D1 learn-mcp-step-10-auth (9f95e1e7-96d0-4f3c-8b0b-5638c51a72ee); KV 4804c55aa6824fc6a63b06e85846174a.
- D1 auth schema applied (37 statements, 15 tables); Neon migration 009_playbook.sql applied on step-10 branch.
- Smoke: GET / 200, well-known 200, unauth /mcp 401, OPTIONS /mcp 204.
- Authenticated MCP E2E (live): OAuth DCR/signup/consent/token OK; tools/list = 15 tools; skills/list = 2 skills (monthly-sales-review, company-playbook) with cacheScope=private; skills/get + resources/read return skill content for both URIs; invalid skill URI returns -32602.
- Claude/ChatGPT Skills over MCP client verification: NOT TESTED

## Deployment (executed)
- Target: separate Worker `learn-mcp-step-10` with isolated Step 10 resources.
- Do not modify Step 07/08/09 resources.
- Required resources: new Neon branch `step-10` from step-09, new Hyperdrive, new D1 auth DB, new KV namespace, Workers AI binding.
- Required env/secrets: DEV_NEON_URL/DEV_NEON_MIGRATIONS_URL for migration, BETTER_AUTH_SECRET, BETTER_AUTH_URL, MCP_RESOURCE_URL; Hyperdrive binding, D1, KV, AI.
- Migration: apply `db/migrations/009_playbook.sql` (and prior migrations on fresh step-10 branch) via `npm run db:migrate` with owner connection.
- Deploy command after approval: `npm run deploy`.
- Expected MCP URL format: `https://learn-mcp-step-10.hashirattari73.workers.dev/mcp`
