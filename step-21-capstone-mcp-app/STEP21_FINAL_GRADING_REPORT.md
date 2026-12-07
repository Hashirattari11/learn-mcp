# Step 21 - Final Grading Report (2026-12-06)

> **This 1000-point model is my own estimated internal rubric, not official Panaversity grading.**
> The official README publishes no numerical marks distribution. Scores count only demonstrated
> evidence; unverified requirements get zero or partial credit.

## Estimated score: 723 / 1000

| # | Requirement | Weight | Earned | Status | Evidence | Remaining gap |
|---:|---|---:|---:|---|---|---|
| 1 | Remote MCP server + good tools | 60 | 60 | PASS - REAL | Live `/mcp` (401 unauth), tool registrations with annotations, local tool tests | - |
| 2 | Auth, many companies, roles, provisioning | 70 | 62 | PASS - REAL | Live sign-up/sign-in/sign-out; org + admin membership per user; live staff read 200 vs manager-only write 403 (role restored) | Password reset flow not verified |
| 3 | Tenant isolation everywhere | 90 | 88 | PASS - REAL | Live 2-org test: 404 read/update/delete, empty list, cross-tenant sales item 404; direct runtime-role RLS proof (0 rows without context, wrong-context read empty, cross-tenant insert 42501) | MCP tool path not tested in a real host |
| 4 | Business data, 3NF, CRUD | 70 | 65 | PASS - REAL | Neon schema with FKs/checks; live product/supplier/stock/PO/sales CRUD | No hard delete (archive); no real DB constraint fuzzing |
| 5 | MCP Apps screens + intent selection | 70 | 60 | PASS - LOCAL | 5 inventory widgets registered; 25/25 intent eval | Real widget rendering in Claude/ChatGPT not verified |
| 6 | Security hardening | 80 | 65 | PARTIAL | Threat model, audience/scope checks, least privilege, sealed confirmations, injection handling, webhook verification | No host pen test; auth tables not RLS; one past local secret exposure |
| 7 | Tests + observability | 60 | 52 | PASS - LOCAL | 91 passed / 1 skipped, 16 files, exit 0; structured logs/traces code | Known workerd close warning; no CI run in this environment |
| 8 | Staging/production, CI/CD, rollback | 50 | 37 | PARTIAL | Staging live; production intentionally not deployed; CI file + rollback doc + committed auth schema replayed on a fresh DB | CI not active from the step subfolder; no production deploy |
| 9 | Monthly price + cost explanation | 20 | 20 | PASS - REAL | $19/$49/$99 + Free Beta; costs in NOTES/CLIENT | - |
| **Core subtotal** | | **570** | **509** | | | |
| 10 | Extra: Workers KV caching | 40 | 25 | PARTIAL | Company settings cache in KV; company tools now registered on MCP | Not exercised through a live MCP host |
| 11 | Extra: Durable Objects | 40 | 25 | PARTIAL | Per-user draft/rate-limit DO tools registered (submit omitted) | Not exercised through a live MCP host |
| 12 | Extra: Skills over MCP | 20 | 14 | PARTIAL | `weekly-reorder-review` + company playbook registered | Not exercised in a host |
| 13 | Extra: Self-serve billing | 20 | 14 | PARTIAL | Billing page/API live; plan cards; webhook code tested | Stripe checkout/portal unverified (no key) |
| **Extras subtotal** | | **120** | **78** | | | |
| 14 | NOTES.md + demo/defence notes | 35 | 33 | PASS - LOCAL | Architecture, Mermaid, extras, evals, setup, demo, price, defence notes | Videos pending |
| 15 | CLIENT.md | 25 | 20 | PARTIAL | Proposal, scope, price, 5 acceptance tests | No real client, feedback PENDING |
| 16 | SECURITY.md | 20 | 18 | PASS - LOCAL | Threat model + real evidence + role verification | No external pen test |
| 17 | DISTRIBUTION / submission pack | 10 | 4 | PARTIAL | Deployment/distribution facts documented | Directory listing not selected/prepared |
| **Documentation subtotal** | | **90** | **75** | | | |
| 18 | Claude integration (real) | 60 | 15 | PARTIAL | OAuth registration fixed and verified (201), authorize redirects to sign-in | No authenticated Claude connection, no `claude.png` |
| 19 | ChatGPT integration (real) | 60 | 8 | PARTIAL | Same generic MCP OAuth endpoint | No ChatGPT connection or screenshot |
| 20 | 25-prompt evaluation (host) | 40 | 30 | PARTIAL | 25/25 local intent eval; dataset updated to Step 21 | No host execution |
| 21 | Client validation | 40 | 8 | NOT APPLICABLE | Owner waived client validation on 2026-12-06; proposal + acceptance tests prepared in CLIENT.md | No client interview/demo (waived, not claimed) |
| 22 | Media evidence (screenshots, demo, defence) | 20 | 0 | BLOCKED | - | Not recorded |
| **Client-facing subtotal** | | **250** | **61** | | | |
| **TOTAL** | | **1000** | **723** | | | |

## Was 970 achieved?

**No.** 970 is not achievable in this environment without fabricating evidence:

- 120 points (Claude + ChatGPT integration) require interactive authenticated host sessions and genuine screenshots/videos.
- 32 points (client validation) require a real client or a classmate acting as one.
- 20 points (media) require recording a demo and defence video.
- 10 points (host evals) require the hosts.

Even with every remaining item perfect, the external blockers cap the attainable score well below 970 under this rubric. I did not inflate any category to close the gap.

## What was fixed in this pass

- Registered previously dead tool modules on the MCP surface: company tools (KV-cached settings), billing tools, durable-object draft tools (submit omitted because its legacy orders table does not exist), and Skills over MCP.
- Added a server-surface regression test (2 cases).
- Replaced the stale 20-prompt step-19 eval set with the 25 Step 21 inventory prompts and recorded the real local results.
- Added Step 21 CI workflow definition and a release/rollback checklist.
- Updated NOTES, CLIENT, SECURITY, DISTRIBUTION, deployment report and blockers to the current deployed reality.
- Removed stale D1 references/dead D1 migration helper.
- Added `007_better_auth.sql` (auth schema for fresh databases), verified by replaying it on a fresh empty Neon database (15 tables created), plus `db/MIGRATIONS.md`.
- Added `STEP21_DEMO_AND_DEFENCE.md` and updated the MCP tools page to list the actual registered tools.

## Remaining blockers

See `STEP21_REMAINING_BLOCKERS.md`.
