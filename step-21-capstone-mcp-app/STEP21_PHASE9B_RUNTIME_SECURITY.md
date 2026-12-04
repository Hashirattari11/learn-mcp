# STEP21 Phase 9B Runtime Security

## DB role evidence (real Neon, Phase 9A/9B)
- `neondb_owner`: rolsuper=false, rolbypassrls=true — BYPASSES RLS. Not for runtime.
- `stockroom_app_test`: rolsuper=false, rolbypassrls=false — least-privilege, RLS enforced.

## Runtime connection findings
- `src/db/pg-client.ts` uses Hyperdrive connection string when configured; otherwise DEV_NEON_URL.
- No hardcoded role in code; role is determined by connection string credentials.
- Added `assertSafeRuntimeDbRole()` to fail when role is superuser or has BYPASSRLS.
- Added env `REQUIRE_SAFE_DB_ROLE=true` to enforce guard in `forTenant()`.
- Tenant context set transaction-locally via `set_config('app.tenant_id', $1, true)`.
- No client-supplied org/user IDs trusted.

## Hyperdrive/Worker
- Step 21 Hyperdrive/Worker/D1/KV not provisioned (placeholders remain). Not changed.
- Cannot verify live connection role without provisioned binding/secret.

## Secrets
- No credentials printed/committed. .dev.vars.example updated with REQUIRE_SAFE_DB_ROLE only.
