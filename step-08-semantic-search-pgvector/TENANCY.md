# Step 07 — Multi-Tenancy: TENANCY.md

## Isolation model decision

- **Shared schema + row-level security (pool):** default for shared-tier companies. One database, one Hyperdrive config, RLS forced on every business table with `USING` / `WITH CHECK` on `current_setting('app.tenant_id', true)`. Cheapest, simplest migrations, fine for small distributors.
- **Schema per tenant (bridge):** rejected for now. Extra schema-per-company code and migrations without a paying customer asking for it.
- **Database per tenant / Neon project per tenant (silo):** chosen for the **enterprise** tier only (Stockroom's large retailer that insists on its own sign-in and its own database). One dedicated Neon database per enterprise company, behind its own Hyperdrive config, with the same numbered migrations applied to both shared and dedicated databases.

**Decision:** shared schema + RLS for shared-tier companies; a dedicated Neon database for an enterprise-tier company. The tenant router picks the client per company tier, and the tool layer never knows which tier it is on.

## Tenant context

Every request resolves `{ orgId, userId, role, tier }` from the verified token via the membership table; the company comes only from the token, never from tool input, and no tool accepts an org/user ID as input.

- `tenantKey(ctx, ...parts)` → `org:<orgId>:<parts>` for KV keys / cache entries.
- `tenantObjectName(ctx)` → `org:<orgId>:user:<userId>` for Durable Object names.
- `tenantEnvelope(ctx, requestId)` → `{ orgId, userId, requestId }` for queue messages, Workflow params, tasks and events.

Membership (role) is re-read per request, so a removed member or demoted admin loses access on the next call.

## Tenant router

`getTenantClient(env, tier)` in `src/db/pg-client.ts`:
- `shared` → shared client (Hyperdrive → shared DB, RLS per transaction via `forTenant`).
- `enterprise` → dedicated client (own Hyperdrive / dedicated connection string, same `forTenant` transaction pattern).

## Company tools (step 07 additions)

- `list_my_companies` — companies the user belongs to, with roles; never switches tokens.
- `get_company_settings` — per-company settings (currency, fiscal year start, sales threshold) via KV cache `org:<orgId>:settings` and database source.
- `update_company_settings` — admin only; writes database, clears cache.
- `invite_member` / `remove_member` — admin only; membership changes take effect on the next call.

## Cross-tenant tests

`tests/tenancy/` — cross-tenant suite proving Company A cannot access Company B through tenant-bound query params, different tenant keys/cache keys, different Durable Object names, org-scoped settings queries, and that no tool accepts org/user/company/tenant ID input. All 5 cross-tenant tests passed in this run. Live-Neon RLS/data-matrix suites are present but skipped in this workdir without DEV_NEON_URL/DEV_NEON_MIGRATIONS_URL. Results also recorded in `NOTES.md`.
