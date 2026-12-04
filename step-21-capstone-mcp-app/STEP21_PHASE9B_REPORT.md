# STEP21 Phase 9B Report

Date: 2026-12-04
Status: **PHASE 9B PARTIAL / BLOCKED ON LIVE RUNTIME INFRA** (local code hardening + real-Neon role evidence done; Hyperdrive/Worker live runtime not provisioned)

## Verdict
Phase 9B verdict: **PARTIAL PASS (local) / BLOCKED (live runtime)**.

## Files changed (Phase 9B)
- `src/db/pg-client.ts` — added `assertSafeRuntimeDbRole()` (checks `pg_roles` for `rolsuper`/`rolbypassrls`), added `REQUIRE_SAFE_DB_ROLE` env flag, wired optional role guard into `forTenant()`.
- `src/inventory-service.ts` — fixed stock movement race: ensure row, `SELECT ... FOR UPDATE`, atomic insufficient-stock check, then `UPDATE on_hand = on_hand + delta`; wired `requireSafeRole` from env.
- `tests/inventory-domain.test.ts` — updated fake DB to support new locked/atomic stock queries.
- `tests/phase5-inventory-ui-api.test.ts` — updated fake DB to support new locked/atomic stock queries.
- `.dev.vars.example` — documented `REQUIRE_SAFE_DB_ROLE`.
- Reports: `STEP21_PHASE9B_REPORT.md`, `STEP21_PHASE9B_RUNTIME_SECURITY.md`, `STEP21_PHASE9B_CONCURRENCY_REPORT.md`, `STEP21_PHASE9B_VERIFICATION_MATRIX.md`, updates to plan/gap/security.

## Runtime database role status
- **Real Neon (Phase 9A evidence):** `neondb_owner` rolsuper=false but **rolbypassrls=true** (BYPASSES RLS) — NOT safe for runtime.
- **Real Neon (Phase 9A evidence):** `stockroom_app_test` rolsuper=false, **rolbypassrls=false** — RLS enforced; suitable least-privilege model.
- Code now supports `REQUIRE_SAFE_DB_ROLE=true` to refuse unsafe roles at runtime.
- Live Hyperdrive/Worker connection role not verifiable (no Step 21 Hyperdrive/Worker provisioned).

## Hyperdrive and Worker status
- `wrangler.jsonc` still has placeholder D1/KV/Hyperdrive IDs; no Step 21 Worker deployed. (NOT AUTHORIZED to create/change/deploy.)
- `wrangler deploy --dry-run`: PASS (config dry-run only; not live proof).

## Real concurrency verification status
- Code fix applied: atomic lock+check+update in `recordStockMovement` (`FOR UPDATE`).
- Real parallel multi-connection race test: **NOT VERIFIED** (no local pg client/connection string; MCP SQL tool is sequential). 
- Real Neon DB constraints confirm negative stock blocked by CHECK.

## Better Auth verification status
- Central Better Auth config inspected (`src/auth.ts`) — single auth system preserved. NOT modified.
- Live sign-in/session/org-membership runtime: **NOT VERIFIED/BLOCKED** (no deployed runtime/bindings).

## Browser/MCP host verification status
- NOT VERIFIED. Widget build passes; no real browser E2E or Claude/ChatGPT host test run.

## Exact tests/results
| Command | Result |
|---|---|
| `npm run typecheck` | PASS (exit 0) |
| `npm test` | PASS tests (13 files, 72 passed, 1 skipped) but vitest process exited 1 due known post-summary worker close-timeout (same environment issue previously noted). |
| `npm run build:widgets` | PASS (exit 0) |
| `npx wrangler deploy --dry-run` | PASS (exit 0) |

## Remaining blockers
1. Provision Step 21 Hyperdrive bound to isolated Neon DB using NO-BYPASSRLS role; store secret safely (not authorized in this prompt).
2. Provision Step 21 Worker/D1/KV bindings (not authorized).
3. Run true parallel concurrency tests with two independent DB connections.
4. Live Better Auth/org runtime verification.
5. Real browser E2E and MCP host verification.

## Final comprehensive verification phase ready?
**NO** — blocked on runtime infra provisioning/credentials, true concurrency proof, and live runtime/host verification.
