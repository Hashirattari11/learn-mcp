# Step 21 - Final Full Verification Report (2026-12-06)

## 1. Executive verdict

The Stockroom Step 21 capstone is **genuinely working, deployed and tenant-isolated on staging**, with real authentication, a real Neon schema under forced RLS, a NO-BYPASSRLS runtime role, and a passing 16-file test suite. The **MCP host integration (Claude/ChatGPT), video evidence, host evaluations and Stripe checkout** remain **BLOCKED** because they need interactive external accounts this environment cannot access. Honest internal estimate: **723 / 1000** (not official grading). 970 is not evidence-supported.

## 2. Staging URLs and deployment

| Item | Value |
|---|---|
| App | https://learn-mcp-step-21-staging.hashirattari73.workers.dev |
| MCP | https://learn-mcp-step-21-staging.hashirattari73.workers.dev/mcp |
| Worker | `learn-mcp-step-21-staging` |
| Latest Version ID | `add78899-fc83-4cfb-be3a-0368488ce4ef` |
| Production | NOT DEPLOYED (requires separate approval) |

## 3. Git verification

- `step-21-done` tag exists and pointed to `ed41ca6` at the start of this audit; HEAD was `ed41ca6`, working tree clean.
- No files outside `step-21-capstone-mcp-app` changed in the recent commits.
- This audit adds one commit after `ed41ca6`. The tag was **not** moved because this task explicitly forbids force-pushing/rewriting.
- No secrets in tracked files (scan found only `.dev.vars.example` placeholders and a localhost test binding).

## 4. Build and tests (re-run independently)

| Command | Result |
|---|---|
| `npm run build:widgets` | PASS (`wrote src/widgets/generated.ts`) |
| `npm run typecheck` | PASS (no TS errors) |
| `npx vitest run` | **16 files passed; 91 passed, 1 skipped; EXIT CODE 0** |
| `npx wrangler deploy --env staging --dry-run` | PASS (`--dry-run: exiting now.`) |
| Lint | No lint script exists in this project (NOT CONFIGURED) |

Known warning: `close timed out after 10000ms` from workerd/Miniflare file handles; the hanging-process reporter showed only FILEHANDLE entries with no application stack. Tests still exit 0.

## 5. Authentication and authorization

| Check | Result | Status |
|---|---|---|
| Sign-in (existing accounts) | 200 | VERIFIED |
| Sign-up endpoint | 200 (creates user + organization + admin membership) | VERIFIED |
| `/sign-up` route | 302 -> `/sign-in` (fixed during this audit; was 404) | VERIFIED |
| Sign-out with Origin | 200, session invalidated (API -> 401) | VERIFIED |
| Sign-out without Origin | 403 (Better Auth CSRF protection) | VERIFIED |
| Dashboard/API unauthenticated | 302 / 401 | VERIFIED |
| Staff read | 200 | VERIFIED |
| Staff manager-only write | **403 FORBIDDEN** (role temporarily set to member, then restored to admin) | VERIFIED |
| MCP unauthenticated | 401 | VERIFIED |

Permissions are enforced server-side in the service layer (`requireStaff`/`requireManager`), not just hidden in the UI.

## 6. Neon, RLS and tenant isolation

- Database: Neon project `stockroom-step21-test`, branch `br-withered-dawn-bcdplxu9`.
- Runtime role `stockroom_app_test`: `rolsuper=false`, `rolbypassrls=false`. `neondb_owner`: `rolbypassrls=true` (migrations only).
- RLS enabled **and forced** on all 15 tenant/business/billing tables.
- Constraints on the core business tables: 9 primary keys, 18 foreign keys, 14 uniques, 16 checks.
- Direct RLS proof **as the runtime role**:
  - No tenant context: `SELECT count(*) FROM products` -> **0 rows**.
  - Tenant context `org_acme`: 3 products, all `org_acme`.
  - Wrong context (`org_north`) reading an Acme product -> **0 rows**.
  - Cross-tenant insert (`org_acme` row while scoped to `org_north`) -> **RLS violation, SQLSTATE 42501**.
- Live two-organization HTTP test: other org gets **404** on read/update/delete, empty list, **404** on a cross-tenant sales order, original record unchanged.

## 7. MCP tools and intent evaluation

- Server registers inventory tools (annotated), 5 MCP Apps widget tools, company/billing/draft extras and the Skills extension. Registration covered by `tests/phase10-server-tools.test.ts`.
- 25-prompt Step 21 dataset: **25/25 PASS locally** (`tests/phase6-intent-eval.test.ts`).
- Live host evaluation: **BLOCKED** (no authenticated Claude/ChatGPT MCP session).

## 8. Claude and ChatGPT integration

| Host | Status | Evidence |
|---|---|---|
| Claude / Claude Desktop | **PARTIAL - host session still BLOCKED** | OAuth dynamic client registration fixed and verified (201); authorize redirects to `/sign-in`; no authenticated host session or `claude.png` |
| ChatGPT custom MCP server | **PARTIAL - host session still BLOCKED** | Same generic MCP OAuth endpoint; no ChatGPT session or `chatgpt.png` |

The generic MCP endpoint is live and auth-enforced (401), which is necessary but not sufficient.

## 9. Billing and pricing

- Prices exact: Free Beta $0, Starter $19, Growth $49, Business $99 - monthly only, no annual.
- `/app/billing` 200; `/api/app/billing` returns `free / inactive / 200`.
- Checkout without Stripe key: 503 `BILLING_NOT_CONFIGURED`.
- Portal without a Stripe customer: 400 `NO_SUBSCRIPTION`.
- Webhook without secret: 500 (not configured); signature verification behavior was verified earlier with a temporary secret (unsigned 400, duplicate ignored, no plan grant from checkout alone).
- **Live Stripe Checkout/Portal/webhook delivery: BLOCKED** (no Stripe credentials).

## 9b. OAuth connector fix (2026-12-07)

The owner's host reported: "Couldn't register with Hashirattari73 MCP's sign-in service" (`ofid_d69c8ffc70e72208`).
Root cause found in the Worker logs: dynamic client registration returned HTTP 500 because two foreign keys in the
Better Auth OAuth tables were wrong:

- `oauthClientResource.clientId` referenced `oauthClient(id)` instead of `oauthClient(clientId)`.
- `oauthClientResource.resourceId` referenced `oauthResource(id)` instead of `oauthResource(identifier)`, and
  `oauthResource.identifier` lacked a unique constraint.

Fixed in the live Neon database and in `db/migrations/007_better_auth.sql`. Verified after the fix:
`POST /api/auth/oauth2/register` returns **201** with a client ID, and
`GET /api/auth/oauth2/authorize?...` returns **302 to `/sign-in`** with the OAuth parameters preserved.
The full host connection still needs the owner to sign in and approve consent in the browser.

## 10. Security findings

| Finding | Severity | Status |
|---|---|---|
| Neon runtime credential appeared in local output in an earlier session | High | **UNRESOLVED** - owner rotation recommended; **not rotated in this task per explicit instruction** |
| Auth tables (`user`, `session`, `member`, ...) are not RLS-protected | Medium | Accepted: Better Auth manages them; app-level session/membership checks + RLS on all business tables |
| Claude/ChatGPT host integration not tested | Medium | BLOCKED (external access) |
| Stripe flows not tested against Stripe | Medium | BLOCKED (no key) |
| No external penetration test | Low | Not performed |
| Vitest close warning | Low | Investigated: FILEHANDLE only, exit code 0 |

Other checks passed: parameterized SQL, Zod input validation, sealed confirmation tokens for destructive actions, audience/scope-checked MCP auth, verified Stripe webhook signatures, untrusted-data wrapping, no secrets tracked in Git.

## 11. Video and screenshot evidence

- `claude.png`: **MISSING**
- `chatgpt.png`: **MISSING**
- Demo video: **NOT RECORDED**
- Defence video: **NOT RECORDED**
- `STEP21_DEMO_AND_DEFENCE.md` contains the full 3-minute shot list and the defence outline. A plan is not a video; screenshots are not videos. Nothing is marked complete.

## 12. Client validation

**NOT REQUIRED** - owner waived client validation on 2026-12-06. `CLIENT.md` keeps the prepared proposal and acceptance tests marked pending; no feedback is invented.

## 13. Internal score (estimated rubric, NOT official)

**723 / 1000**

| Category | Weight | Earned | Status |
|---|---:|---:|---|
| Remote MCP server + tools | 60 | 60 | PASS REAL |
| Auth, orgs, roles, provisioning | 70 | 62 | PASS REAL |
| Tenant isolation | 90 | 88 | PASS REAL |
| Business data, 3NF, CRUD | 70 | 65 | PASS REAL |
| MCP Apps screens + intent | 70 | 60 | PASS LOCAL |
| Security hardening | 80 | 65 | PARTIAL |
| Tests + observability | 60 | 52 | PASS LOCAL |
| Staging/production/CI/CD/rollback | 50 | 37 | PARTIAL |
| Monthly price + costs | 20 | 20 | PASS REAL |
| Extras (KV, DO, Skills, billing) | 120 | 78 | PARTIAL |
| Documentation (NOTES/CLIENT/SECURITY/DISTRIBUTION) | 90 | 75 | PARTIAL |
| Claude integration | 60 | 15 | PARTIAL |
| ChatGPT integration | 60 | 8 | PARTIAL |
| 25-prompt host evaluation | 40 | 30 | PARTIAL (local only) |
| Client validation | 40 | 8 | NOT APPLICABLE (waived) |
| Media evidence | 20 | 0 | BLOCKED |

Points lost mainly to host integration (107), media (20), extras not exercised live, and Stripe/host evaluation gaps. See `STEP21_FINAL_GRADING_REPORT.md` for the per-requirement table.

## 14. Remaining blockers

1. Claude/ChatGPT access (external, owner action).
2. Stripe test credentials + dashboard config (external).
3. Video recording (owner action).
4. Screenshots (owner action).
5. Neon credential rotation (owner action; intentionally not done here).
6. Production deploy (not authorized; not needed).

## 15. Exact manual actions required

1. Add the MCP URL in Claude and ChatGPT, authorize, run the 25 prompts, capture `claude.png` and `chatgpt.png` in this folder.
2. Record the 3-minute demo and the <=10-minute defence (script in `STEP21_DEMO_AND_DEFENCE.md`), upload unlisted, put links in `NOTES.md`.
3. Rotate `stockroom_app_test` in Neon, set `DEV_NEON_URL` with `wrangler secret put --env staging`, verify staging.
4. Add Stripe test secrets and run `npm run stripe:setup` + `npm run stripe:verify`.
5. Submit through the form with the fork URL and live server URL.

## Requirement status summary

| Area | Status |
|---|---|
| Remote MCP server and tools | VERIFIED |
| Sign-in, many companies, roles | VERIFIED |
| Tenant isolation | VERIFIED |
| Business data and 3NF | VERIFIED |
| MCP Apps widgets | PARTIAL (local; host rendering BLOCKED) |
| Intent evaluation | PARTIAL (25/25 local; host BLOCKED) |
| Security hardening | PARTIAL |
| Tests and observability | PARTIAL |
| Staging / production / CI-CD | PARTIAL |
| Price and costs | VERIFIED |
| Extras | PARTIAL |
| Claude / ChatGPT | BLOCKED |
| Videos / screenshots | BLOCKED |
| Client validation | NOT REQUIRED (owner waiver) |
| Directory listing | NOT REQUIRED (not selected) |
