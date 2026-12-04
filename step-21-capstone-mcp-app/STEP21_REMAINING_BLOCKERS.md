# STEP21 Remaining Blockers (Post Phase 10A)

1. **CF D1 free-tier limit (CRITICAL, confirmed):** D1 is required for Better Auth + tenant/role resolution. `wrangler d1 create` returned max-databases error. No free-tier-safe fix without quota/limit change or approved auth-storage migration.
2. **Hyperdrive not created (HIGH):** blocked by secure NO-BYPASSRLS connection wiring / staging not deployable.
3. **Staging secrets not configured (HIGH):** BETTER_AUTH_SECRET/URL/MCP_RESOURCE_URL/REQUIRE_SAFE_DB_ROLE.
4. **Worker not deployed (HIGH):** no staging URL.
5. **Real browser E2E (HIGH):** blocked.
6. **Real MCP host verification (HIGH):** blocked.
7. **True parallel concurrency (MEDIUM):** not proven.
8. **Customer sales-order module (MEDIUM):** not in schema; not faked.
9. **AI model integration (MEDIUM):** graceful unavailable only.
10. **Vitest process exit (LOW):** tests pass (72/1 skipped) but process exits 1 due @cloudflare/vitest-pool-workers close timeout; assertion failures = none.

## Resources created (isolated Step 21)
- KV namespace `stockroom-step21-staging-kv` (de01eff19dd147e088360de78a483df3).
