# Step 21 - Functional Audit Report (2026-12-07)

Independently re-checked against the deployed staging app, the Neon schema, the Worker logs and the local code.
Detail per feature: `STEP21_BUSINESS_WORKFLOWS_REPORT.md`.

## Application surface

| Area | Status | Evidence |
|---|---|---|
| Landing page | VERIFIED | 200; real pricing ($0/$19/$49/$99 monthly) |
| Sign-in / sign-up / sign-out | VERIFIED | `/sign-in` 200 with "Create account"; sign-up API 200; sign-out invalidates session (API 401); `/sign-up` redirects 302 |
| Organization provisioning | VERIFIED | First sign-up creates organization + admin membership in Neon |
| Dashboard | VERIFIED | 200; real tenant data |
| Analytics | VERIFIED | 200; real aggregates |
| Sales | FIXED AND VERIFIED | Real order/payment metrics from the tenant's DB |
| Customer Orders | FIXED AND VERIFIED | Manual items, state machine, reservations, shipping movements, history |
| Products | PARTIAL | CRUD/archive/search real; selling price added; no combined detail page |
| Stock Levels / Movements / Low Stock | PARTIAL | Real and atomic; extra movement reasons missing |
| Suppliers | VERIFIED | CRUD + search |
| Purchase Orders | PARTIAL | CRUD/status real; partial receiving not implemented |
| Reorder | PARTIAL | Low stock + draft PO; no suggestion approval workflow |
| AI Assistant | FIXED AND VERIFIED | Real Workers AI answer from tenant data; read-only |
| MCP Tools | VERIFIED | MCP URL + connect instructions; 35 registered tool/widget names listed |
| Team | PARTIAL | Displays workspace/role/email; full member admin UI is limited |
| Settings | PARTIAL | Displays workspace, org, plan notes, runtime role requirement |
| Billing | PARTIAL / BLOCKED | Page + API + tests; live Stripe checkout blocked without keys |
| Mobile responsiveness | NOT VERIFIED | No browser automation run; CSS uses responsive breakpoints |
| Accessibility | PARTIAL | Skip link, labels, aria attributes, keyboard focus styles present; no audit tool run |

## API

- Authenticated `/api/app/*` returns 200 with JSON; unauthenticated returns 401; no membership returns 403.
- Cross-tenant: another organization receives 404 for read/update/delete and an empty list; cross-tenant order item 404.
- Errors are consistent JSON `{ ok:false, error:{ code, message, recoverable } }`.
- App pages redirect unauthenticated users (302).

## MCP

- `/mcp` unauthenticated: 401 with Bearer challenge.
- OAuth discovery: `/.well-known/oauth-protected-resource` and `/api/auth/.well-known/oauth-authorization-server` return valid metadata.
- Dynamic client registration: **201** after the OAuth FK fix (was 500 - the reported connector error).
- Authorize: 302 to `/sign-in` with parameters preserved.
- Full host session (token issuance, tool discovery, widget rendering in Claude/ChatGPT): **BLOCKED** without an interactive host login.
- 25-prompt intent eval: 25/25 local (see `evals/step21-local-results.md`).

## Database

- Connectivity: verified through the deployed Worker and the Neon management tools.
- Schema: 3NF inventory/purchasing, customers, sales orders, billing, Better Auth.
- Constraints: 9 PK, 18 FK, 14 unique, 16 check on the core business tables.
- RLS: enabled and forced on all 15 tenant/business/billing tables; under the runtime role with no tenant context products returns 0 rows; wrong-tenant reads return 0 rows; cross-tenant insert raises 42501.
- Runtime role `stockroom_app_test`: `rolsuper=false`, `rolbypassrls=false`. Owner is never runtime.

## Security

- Webhook signature verification, dedupe, server-side price/plan mapping, no plan from redirect alone.
- Sealed confirmations for destructive actions; untrusted-data wrapping; parameterized SQL; Zod validation.
- CSRF: Better Auth rejects sign-out without Origin (403) and accepts the browser origin.
- Unresolved: Neon credential exposure (owner rotation required; not rotated per instructions).
- Auth tables are Better Auth-managed and not RLS-protected.

## Tests and build

- `npm run build:widgets`: PASS
- `npm run typecheck`: PASS
- `npx vitest run`: **17 files passed; 94 passed, 1 skipped; exit code 0**
- `npx wrangler deploy --env staging --dry-run`: PASS
- Known warning: workerd/Miniflare close timeout (FILEHANDLE only); tests exit 0.

## Honest verdict

The application is a working multi-tenant inventory/purchasing/sales SaaS on staging with real auth, real data and real tenant isolation. It is **not** yet the full business system requested: partial PO receiving, returns, reorder approval, assistant write-actions, live MCP host verification and Stripe checkout remain incomplete or blocked.
