# STEP21 Phase 10A Infrastructure Options

## Option A — Remove D1 binding
**Rejected.** D1 is required for Better Auth and tenant/role resolution.

## Option B — Reuse existing Step 21 D1
**Not available.** No Step 21 D1 exists. Other D1 DBs belong to Steps 03-20 and must not be modified.

## Option C — Move Better Auth to Neon/Postgres
**Not selected now (unsafe/risky without migration phase).** Would require adapter/config/migration changes and full auth retest. Could be future work with explicit plan.

## Option D — Free-tier limit / stop
**Current state.** CF account at D1 max on free tier. Cannot create required staging D1 without freeing quota or authorized limit increase.

## Hyperdrive
Can be created independently of D1, but requires NO-BYPASSRLS role connection secret to be configured securely. I did not create it to avoid secret exposure. Block remains.

## KV
`stockroom-step21-staging-kv` (de01eff19dd147e088360de78a483df3) exists and is wired in staging config. OK.

## Recommended safe path
1. Authorized CF account cleanup/quota increase for D1 (free-tier compatible) OR explicit approval to migrate Better Auth storage to Neon with full migration plan.
2. Create isolated Step 21 staging D1.
3. Create Hyperdrive with `stockroom_app_test` NO-BYPASSRLS role via secure secret handling.
4. Set staging secrets, apply migrations, deploy staging, run smoke tests.
