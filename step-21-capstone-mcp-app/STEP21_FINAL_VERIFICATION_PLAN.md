# STEP21 Final Verification Plan

Date: 2026-12-04
Mode: Verification-only (no feature work, no fixes, no deploy)

## Method labels
PASS — REAL / PASS — LOCAL / FAIL / BLOCKED / NOT VERIFIED / NOT APPLICABLE

## Categories

| Category | What to verify | Method | Expected evidence | Prereqs |
|---|---|---|---|---|
| A Repo/architecture | isolation, no Steps 03-20 touched, no 2nd auth, no secrets committed, structure | git status/diff, code inspection, file scan | file list + inspection notes | repo access |
| B Landing page | `/` renders, nav/CTA/sign-in/footer/mobile/SEO | code inspection + local route test; browser E2E if available | route response/test or browser evidence | browser runtime (blocked) |
| C Auth/session | Better Auth sign-in/out/session/roles/org resolution/no client tenant IDs | code inspection + local tests + real runtime if available | test results + code evidence | deployed runtime/creds (blocked) |
| D Real DB/RLS | PG17, migrations, RLS enabled/forced, NO-BYPASSRLS runtime role, 2-org isolation, no leakage, rollback | real Neon MCP SQL read-only checks on stockroom-step21-test; review Phase 9A evidence | SQL results | Neon MCP access |
| E Inventory logic | products/suppliers/stock/PO CRUD/validation/transitions/totals | local tests + code inspection + real DB spot checks | test output + SQL | isolated DB |
| F Concurrency | parallel deductions/receipts/updates/rollback consistency | code inspection; real parallel clients if possible | test evidence | 2 independent DB connections (blocked) |
| G SaaS UI | all /app routes render/protect/load/empty/error/responsive/no dead UI | code inspection + local tests; browser E2E if available | route tests/screens | browser runtime (blocked) |
| H MCP tools/widgets | 16+ tools + 5 widgets schemas/auth/tenant/validation/render | code inspection, build, tests | build/test evidence | real MCP host (blocked) |
| I Intent eval | rerun 25 prompts | run eval test/script | actual output | local |
| J Security | SQLi/tenant/authz/validation/headers/prompt injection/token reuse | code inspection + security tests + safe SQL checks | test + code evidence | local/real DB |
| K Performance/reliability | query behavior/pagination/errors | code inspection only (no load env) | notes | staging (blocked) |
| L Build/tests/deploy readiness | typecheck, tests, build, dry-run, env docs | run commands | exact outputs | local |
| M Docs/handover | NOTES/CLIENT/SECURITY/DISTRIBUTION/plan/gap/setup | file inspection | presence/accuracy notes | local |

## Blockers expected
- No live deployed Step 21 Worker / no Hyperdrive runtime binding / no browser / no MCP host / no 2 parallel DB clients.
