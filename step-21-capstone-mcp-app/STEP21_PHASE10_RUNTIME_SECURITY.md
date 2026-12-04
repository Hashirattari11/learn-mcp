# STEP21 Phase 10 Runtime Security

## Neon role verification (real, isolated project stockroom-step21-test)
- `neondb_owner`: rolsuper=false, **rolbypassrls=true** — MUST NOT be used for app runtime.
- `stockroom_app_test`: rolsuper=false, **rolbypassrls=false** — approved least-privilege runtime role.

## Enforcement in code
- `src/db/pg-client.ts` supports `REQUIRE_SAFE_DB_ROLE=true` to refuse superuser/BYPASSRLS runtime roles.
- Tenant context is transaction-local via `set_config('app.tenant_id', $1, true)`.
- Server-side auth/tenant resolution; no client-supplied org/user IDs trusted.

## Staging runtime status
- Hyperdrive for Step 21 staging NOT created/configured.
- No staging secrets configured.
- No runtime connection verified.

## Required before deploy
- Create Hyperdrive using `stockroom_app_test` (NO-BYPASSRLS) credentials via secure mechanism.
- Set `REQUIRE_SAFE_DB_ROLE=true`.
- Do not use `neondb_owner`.
