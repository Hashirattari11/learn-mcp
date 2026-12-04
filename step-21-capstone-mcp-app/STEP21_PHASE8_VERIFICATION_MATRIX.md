# STEP21 Phase 8 Verification Matrix

Date: 2026-12-04 (local)
Legend: VERIFIED LOCALLY / VERIFIED WITH MOCKS / VERIFIED AGAINST REAL DATABASE / VERIFIED IN REAL BROWSER / VERIFIED IN REAL MCP HOST / VERIFIED IN STAGING / NOT VERIFIED / BLOCKED

| Area | Check | Result | Evidence / note |
|---|---|---|---|
| Local build | `npm run build:widgets` | VERIFIED LOCALLY | Exit 0; widgets built; `src/widgets/generated.ts` written |
| Local types | `npm run typecheck` | VERIFIED LOCALLY | Exit 0 (`wrangler types` + `tsc` + widget tsconfig) |
| Local tests | `npm test` | VERIFIED WITH MOCKS / VERIFIED LOCALLY | Exit 0; `13 files passed`, `72 passed | 1 skipped (73)`. Post-test workers-pool close-timeout warning after summary; not a test failure |
| Phase 6 intent eval | 25-prompt eval in tests + JSON artifact | VERIFIED LOCALLY | `tests/phase6-intent-eval.test.ts` passed in suite; `evals/phase6-intent-eval-results.json` shows 25/25 pass |
| Phase 7 security tests | Security regression tests in suite | VERIFIED WITH MOCKS / VERIFIED LOCALLY | `tests/phase7-security.test.ts` and `tests/phase7-kpi-accuracy.test.ts` passed |
| Deploy config dry-run | `npx wrangler deploy --dry-run` | VERIFIED LOCALLY | Exit 0; dry-run completed (no deploy) |
| Infra discovery | Cloudflare/ local tooling read-only audit | VERIFIED LOCALLY | `STEP21_PHASE8_INFRASTRUCTURE_AUDIT.md`; wrangler whoami/list commands used read-only |
| Real PostgreSQL integration | Apply migrations on isolated real DB | BLOCKED | No isolated local Postgres/docker/psql; no Step 21 Neon/Hyperdrive test DB configured |
| Real RLS runtime | Two-org real DB allow/deny tests | BLOCKED | No real DB available; static SQL inspection only |
| Missing-tenant-context runtime | Real DB no-tenant query denied | BLOCKED | No real DB available |
| DB role/BYPASSRLS verification | Verify app role cannot bypass RLS | BLOCKED | No real DB role/connection available |
| Transaction rollback | Real DB rollback on failed multi-step ops | NOT VERIFIED | Mocked tests cover logic; no real Postgres runtime |
| Concurrency | Concurrent stock updates on real DB | NOT VERIFIED | No real DB/runtime concurrency harness |
| Real auth sign-in/session | Better Auth real sign-in/session expiry/sign-out | BLOCKED | No deployed/staging app + no real auth DB/env wiring for Step 21 |
| Org membership/roles (real) | Staff/manager/unauthorized real flows | VERIFIED WITH MOCKS / BLOCKED (real) | Mocked tests pass; real runtime blocked |
| Protected /app routes (real browser) | Redirect/authorized access in browser | NOT VERIFIED | No browser E2E run |
| Authenticated /api/app/* (real runtime) | Real session-backed API calls | VERIFIED WITH MOCKS / NOT VERIFIED (real runtime) | Mocked API tests pass |
| MCP auth context | Real MCP authenticated tenant context | BLOCKED | No deployed endpoint/real host test |
| Browser E2E workflows | Product/stock/supplier/PO/reorder flows | BLOCKED | No browser E2E framework/session |
| Responsive/layout checks | Desktop/tablet/mobile | NOT VERIFIED | No browser run |
| Console/network errors | Real browser runtime | NOT VERIFIED | No browser run |
| MCP widget registration | Local resource/tool registration | VERIFIED LOCALLY | Code inspection + build/typecheck/tests |
| MCP host rendering (Claude/ChatGPT) | Actual host render/interaction | NOT VERIFIED / BLOCKED | No live host access |
| Widget tool calls in host | Real host tool invocation/refresh | NOT VERIFIED | No live host access |
| Widget mutation confirmations in host | Real user-confirmed flows | VERIFIED WITH MOCKS / NOT VERIFIED (host) | Local logic/tests only |
| Cloudflare staging deploy | Deploy to existing authorized staging env | BLOCKED | No Step 21 staging resources/bindings/secrets; no deploy permission exercised |
| Runtime security headers/logging | Deployed runtime verification | NOT VERIFIED | No deployed runtime |
| Secrets in browser bundles | Bundle/runtime inspection on deployed app | NOT VERIFIED | No deployed build served; source inspection shows no DB creds in widgets |
| Staging smoke tests | Public/auth/app/MCP smoke on staging | BLOCKED | No staging deployment |

## Summary counts (high-level)
- VERIFIED LOCALLY: build/typecheck/dry-run/discovery/intent-eval artifact presence.
- VERIFIED WITH MOCKS: unit/integration/security/domain tests.
- REAL DB / REAL BROWSER / REAL MCP HOST / STAGING: not verified or blocked due environment/resource constraints.
