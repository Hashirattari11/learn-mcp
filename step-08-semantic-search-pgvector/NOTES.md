# Step 08 — Semantic Search with pgvector

## Status
- Implemented and deployed to Step 08 Worker. Authenticated MCP smoke is blocked by BETTER_AUTH_SECRET mismatch with shared D1 JWKS (see Blockers).

## Live MCP URL
- https://learn-mcp-step-08.hashirattari73.workers.dev/mcp

## What this step adds
- pgvector semantic search over company policy documents (`policy_documents`, `policy_passages`) with forced RLS.
- `products.description` + `products.description_embedding vector(1024)` for semantic product search.
- MCP tools: `search_sales_policy` (cited passages or abstain), `find_products` (semantic product search), `add_policy_document` (admin-only ingestion, replaces document version in transaction).
- Deterministic test embedder (`TEST_EMBEDDER=1`) for CI; Workers AI `@cf/baai/bge-m3` (1024 dims) for real embeddings. REST fallback supported for scripts with CF API creds.
- Retrieval eval: `evals/retrieval.json` (12 cases, 6 per company, 5 answerable + 1 abstain). `npm run eval:retrieval`.

## Architecture / DB changes
- Neon branch: `step-08` (`br-broad-pine-be6ecmpe`) created from `step7` (`br-cool-dust-be0ohyzk`), project `patient-surf-87080873`.
- Migration `008_pgvector.sql`: enables `vector`, creates `policy_documents`, `policy_passages` (org_id, document_id, line, content, embedding vector(1024)), adds product description/embedding columns, HNSW indexes, forced RLS policies.
- Connector grants applied for policy tables (SELECT/INSERT/UPDATE/DELETE; no TRUNCATE).

## Cloudflare resources
- Worker: `learn-mcp-step-08` (https://learn-mcp-step-08.hashirattari73.workers.dev)
- Version: `e5748fcc-477a-4267-8732-fdc5409d5a27`
- Hyperdrive: `2ead488fdc4e4a9dbe418c178d13e5bf` (learn-mcp-step-08, points to step-08 Neon branch, caching disabled)
- D1: shared `learn-mcp-step-04-auth` (95d44192-3b68-4fcb-89a8-e7e0a07ec155)
- KV: shared `26850e96b6044b87b0d5117ba24d7eda`
- AI binding: Workers AI
- Secrets set: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `MCP_RESOURCE_URL`

## Security / tenant isolation
- `policy_documents` and `policy_passages` have `ENABLE/FORCE ROW LEVEL SECURITY` with `org_id = current_setting('app.tenant_id', true)`.
- Semantic search queries run inside `forTenant()` transaction; orgId comes from verified tenant context, never tool input.
- `add_policy_document` requires admin role; validates size/passage count; replaces document in one transaction.
- `search_sales_policy` abstains below similarity threshold and returns citation fields (documentId, title, line, similarity).

## Verification
- `npm run typecheck`: PASS
- `npm test`: PASS (11 files, 44 tests)
- `npm run eval:retrieval` (TEST_EMBEDDER=1): PASS — found_in_top3 10/10 (100%), abstentions 2/2 (100%), threshold 0.3
- Live smoke (unauthenticated): `GET /` 200; `POST /mcp` 401 with WWW-Authenticate + CORS; `OPTIONS /mcp` 204; `GET /.well-known/oauth-protected-resource/mcp` 200
- Live authenticated MCP tool discovery/OAuth token: **BLOCKED** (see below)

## Blockers
- **BETTER_AUTH_SECRET mismatch (production):** token endpoint returns 500 with BetterAuthError "Failed to decrypt private key..." because the shared D1 JWKS was encrypted with the production Better Auth secret, but the secret set on `learn-mcp-step-08` was taken from local `.dev.vars` and does not match. Fix: set the correct production `BETTER_AUTH_SECRET` on worker `learn-mcp-step-08` (same value as step-07 production). Do **not** clean up JWKS or disable private key encryption in shared D1.
- **Claude Desktop / ChatGPT interactive verification:** not performed in this environment. Do not claim client compatibility without actual client test.

## Step 07 safety
- Step 07 Worker, Hyperdrive, branches, and resources not modified. Step 08 uses separate Worker name and separate Hyperdrive.
