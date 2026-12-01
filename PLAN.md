# Step 07 — Multi-Tenant MCP Servers and Databases: Requirements and Implementation Plan

## 1. Official requirements (from `step-07-multi-tenancy/README.md` and the task brief)

R1. **Shared and dedicated database routing.** One deployment serves many companies; choose per-customer isolation model: shared schema + RLS (pool), schema per tenant (bridge), or database/project per tenant (silo). Decision expected: shared schema + RLS for most, dedicated Neon database for enterprise tier.

R2. **Company settings.** Per-company settings (currency, fiscal year start, sales threshold), stored in Neon with RLS and cached in Workers KV under `org:<orgId>:settings`, admin-only update, cache cleared on update.

R3. **Company membership management.** `list_my_companies`, `get_company_settings`, admin-only `update_company_settings`, admin-only `invite_member`, admin-only `remove_member`; a removed member loses access on next call.

R4. **Secure tenant context enforcement.** Resolve `{ orgId, userId, role, tier }` once per request from the verified token; re-check membership + current role per request (removed/demoted users lose access); no tool accepts org/user ID as input.

R5. **Cross-company data isolation.** Automated cross-tenant tests proving Company A cannot access Company B (guessed order IDs, resource URIs, KV keys, WHERE-less queries blocked by RLS, switching to a company the user does not belong to, access after removal). All attempts must fail.

## 2. Implementation plan (ordered)

- P0. Folder setup — DONE this session: `step-07-multi-tenancy/` created; Step 06 source/config copied (src, tests, db, scripts, wrangler.jsonc, package.json, tsconfig, vitest config, worker types, .dev.vars.example); README kept; no README/NOTES copy.
- P1. Rename Worker `learn-mcp-step-06` → `learn-mcp-step-07` in wrangler.jsonc; package name → `learn-mcp-step-07`; keep D1 auth DB (`learn-mcp-step-04-auth`); keep Hyperdrive binding (placeholder) and add settings KV binding later if needed.
- P2. Write `TENANCY.md`: three-model comparison + decision (shared+RLS default; dedicated DB for enterprise) + cross-tenant test results.
- P3. Extend tenant context: `TenantContext { orgId, userId, role, tier }`; resolve tier from new `tenants` table (migration `006_tenants.sql` on dev branch only later); helpers `tenantKey`, `tenantObjectName`, `TenantEnvelope`.
- P4. Add tenant router: shared → shared client via `forTenant`; enterprise → dedicated client (own Hyperdrive / dedicated dev DB); tool code unaware of tier.
- P5. Add company tools: `list_my_companies`, `get_company_settings`, `update_company_settings` (admin, KV cache, invalidate), `invite_member`, `remove_member`.
- P6. Wire enforcement in `src/index.ts` (`requireMcpAuth` → tenant incl. tier → handler) and `src/handler.ts`.
- P7. Add `tests/tenancy/` cross-tenant suite; extend existing suites.
- P8. Write Step 07 `NOTES.md`; final report.

## 3. Reusable components from Step 06 (reuse, do not rewrite)

- `src/db/pg-client.ts`: `createClient(env)`, `forTenant(client, orgId, fn)` — REUSE for shared tier.
- `src/db/queries.ts`: business SQL (listOrders, salesSummary, insertOrder, describeSchema, answerBusinessQuestion, compareDesigns) — REUSE (tenant-scoped via orgId + RLS).
- `src/tenant.ts`: `TenantContext`, `resolveTenant`, `tenantKey`, `isAdmin` — EXTEND with `tier`.
- `src/auth.ts`: Better Auth + `mcp()` plugin + `organization()` — REUSE; membership re-check semantics already partly present.
- `src/index.ts` / `src/handler.ts` / `src/server.ts`: MCP wiring — REUSE pattern, add tier.
- `src/business-tools.ts`: tool registration pattern — REUSE, add company tools.
- `tests/*`: patterns (fake queryables, MCP handler, isolation matrix, data matrix) — REUSE for tenancy tests.
- `db/migrations/*`, `db/roles.sql`: REUSE (add `006_tenants.sql`).

## 4. Safety constraints (strict)

- No deploy, no production SQL/migrations, no destructive ops, no production data changes, no invented credentials/IDs, no secrets exposure, no production DB credentials for tests, no skipping requirements, no unverified PASS claims.

## 5. Test plan

- Unit: tenant helpers, tenantKey scoping, envelope, no-org-id-input.
- Cross-tenant: `tests/tenancy/` with shared + dedicated companies; attempts must fail.

## 6. Expected final status

- DEV VERIFICATION COMPLETE / PRODUCTION PENDING (as with Step 06), then later steps.

---

**Next action:** implement P1–P5 core (tenant module + router + company tools), then tests, then NOTES.md.
