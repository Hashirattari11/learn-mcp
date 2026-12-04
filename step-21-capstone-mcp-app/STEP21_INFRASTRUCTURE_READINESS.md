# STEP21 Infrastructure Readiness (Read-Only Audit)

Date: 2026-12-04  
Scope: read-only inspection only. No resources created/modified/deleted. No deploy. No Stripe live/test dashboard changes. No paid upgrades.

## Checks performed (safe/local)
- Read Step 21 README infra/deploy requirements.
- Read Step 20 `wrangler.jsonc`, `.dev.vars.example`, `NOTES.md`, `STEP20_GAP_ANALYSIS.md`.
- Confirmed Wrangler CLI available locally: `wrangler 4.171.0`.
- Did **not** run mutating Wrangler commands; did not apply migrations; did not create secrets/resources.

## Required infrastructure (Step 21)

| Area | Required for Step 21 | Current local evidence | Readiness | Blocker / note |
|---|---|---|---|---|
| Cloudflare Worker | New worker `learn-mcp-step-21` (isolated) | Step 20 worker config exists as template | Code-ready | Deploy blocked until resources/provisioning approved |
| D1 (auth) | New D1 database for Step 21 sign-in | Step 20 uses D1 (`DB`) | **Blocked** | Prior steps report D1/Hyperdrive quota exhaustion; no deletion/modification allowed |
| Neon Postgres | New Neon project or branch for Step 21 data; migrations; 2 sample companies seed | Step 20 uses Hyperdrive + Neon migrations | **Blocked/External** | No Neon project/branch creation performed; quota/account approval unknown from local audit |
| Hyperdrive | Binding to Step 21 Neon DB | Step 20 has placeholder binding | **Blocked** | Prior Step 20/19 notes: Hyperdrive quota limits prevented provisioning |
| KV | Tenant-scoped cache/settings (and any existing uses) | Step 20 has KV placeholder | Likely blocked by account quota state | Needs isolated namespace; not created |
| Queues | If/when background import/events/work selected (and existing Step 20 pattern) | Step 20 queue config exists | Blocked until provisioned | Step 21 may reuse pattern; must use isolated Step 21 names |
| Workflows | If/when approval/report extra selected (and existing pattern) | Step 20 workflow exists | Blocked until provisioned | Isolated Step 21 workflow name/binding needed |
| Durable Objects | UserState/CompanyUsage or PO draft/rate-limit objects | Step 20 DOs exist | Blocked until deploy/provision | New Step 21 migrations/tags needed; isolated names |
| Workers AI | Needed if search-by-meaning extra chosen (`bge-m3`) | Step 20 has `AI` binding | Unknown/External | Remote binding availability not live-verified; local tests may warn/use remote |
| Stripe (test mode) | Only if self-serve billing extra chosen; test mode only | Step 20 has test-mode code/placeholders | Deferred/Blocked | No dashboard config, no live checkout/webhooks, no real txns |
| CI/CD | Staging+production deploy workflow | No Step 21 CI workflow present | Local file work possible | Real deploy secrets/targets blocked |
| Secrets/env | `.dev.vars.example` + Wrangler secrets for Step 21 | Step 20 example exists | Partially ready | Real secrets must not be committed; secret setup blocked until remote env exists |

## Known blockers (confirmed from prior Step 20 state / constraints)
- Step 20 notes: "Cloudflare D1/Hyperdrive quota limits prevent provisioning isolated Step 20 resources; no existing resources were deleted/modified/upgraded."
- Same constraint applies to Step 21: cannot provision new D1/Hyperdrive (and possibly other resources) without quota/approval.
- User instruction for this audit: do not provision/modify/delete/upgrade/deploy.
- Live Claude/ChatGPT evaluation and screenshots require deployed `/mcp` + client access.
- Stripe live/test dashboard integration explicitly deferred.

## Safe alternatives (planning)
- Implement Step 21 locally first (schema, tools, widgets, tests, docs) using Step 20 patterns.
- Use `wrangler dev`/local tests/mocked integrations where possible.
- Keep all Cloudflare/Neon resource IDs as placeholders until explicit approval and quota availability.
- If D1/Hyperdrive quota remains exhausted: do not delete existing resources; request quota/plan decision or use a separately approved account (only with explicit approval).
- For search extra, keep feature behind binding checks and mock embeddings in unit tests.
- For billing extra, reuse Step 20 local test-mode code paths; defer real Stripe objects/webhook/deploy.

## Readiness verdict (updated after Phase 0+1 and Phase 2)
- **Local coding/docs readiness:** READY (Phases 0, 1 and 2 implemented locally).
- **Remote provisioning/deploy/readiness:** NOT READY (blocked by known Cloudflare quota/approval constraints and deferred external integrations).
- **Overall:** **READY WITH BLOCKERS**.