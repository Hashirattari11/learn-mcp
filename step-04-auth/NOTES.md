# Step 04 — Adding Authorization with Better Auth and D1

**Live `/mcp` URL:** _not deployed. No production URL has been invented. Local testing uses `http://localhost:8787/mcp`._

## What was built

The step 3 notes server is now behind OAuth sign-in:

- `src/auth.ts` builds Better Auth per request with the D1 binding (`database: env.DB`), `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, the JWT plugin (`disableSettingJwtHeader: true`, and `/token` disabled), the **MCP plugin** (`@better-auth/mcp`) as the OAuth authorization server, and the organization plugin.
- A personal company is created for each new user in `databaseHooks.user.create.after`; the user is its admin.
- OAuth discovery, authorize, token, consent and UserInfo endpoints are served by `auth.handler` at `/api/auth/*` and `/.well-known/*`. Only `/sign-in` and `/consent` are custom pages.
- `/mcp` is wrapped in `requireMcpAuth` with `legacy: "reject"`, audience/issuer/expiry validation and `requiredScopes: ["mcp:read"]`. Missing tokens get a 401 with an RFC 9728 `WWW-Authenticate` challenge.
- Discovery URLs: protected resource metadata at `/.well-known/oauth-protected-resource`; authorization-server metadata at `/api/auth/.well-known/oauth-authorization-server` (the issuer is `http://localhost:8787/api/auth` locally). There is no bare-root AS metadata route.
- The verified token's `sub` is resolved to `{ orgId, userId, role }` by querying the D1 `member` table on **every request**. No tool accepts a company or user ID.
- Notes now live in KV under `org:<orgId>:user:<userId>:note:<noteId>`; `list_notes` only lists that prefix.
- A new admin-only `list_company_members` tool returns a 403-style tool error for members.

## Configuration and secrets

`wrangler.jsonc` has two bindings: `NOTES` (KV) and `DB` (D1). The D1 `database_id` is the clearly marked placeholder `REPLACE_WITH_YOUR_D1_DATABASE_ID`; local development and tests use Miniflare's local D1, so no Cloudflare database is needed yet. **You need the real database_id only when deploying.**

Secrets are read from environment variables, never hardcoded. A local `.dev.vars` (gitignored) was generated with a random `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL=http://localhost:8787` and `MCP_RESOURCE_URL=http://localhost:8787/mcp`. The secret value is not recorded anywhere else. `.dev.vars.example` contains placeholders only.

For production you must set, in your own account:

```powershell
npx wrangler d1 create learn-mcp-step-04-auth
npx wrangler secret put BETTER_AUTH_SECRET
npx wrangler secret put BETTER_AUTH_URL
npx wrangler secret put MCP_RESOURCE_URL
```

Paste the D1 `database_id` from the first command into `wrangler.jsonc` before deploying. **Do not deploy until you have done this.**

## Database integration

Better Auth auto-detects the D1 binding; no separate adapter package or "Better Auth Infra" is used. `src/db/migrate.ts` uses `getMigrations` from `better-auth/db/migration` to create core, OAuth-provider and organization tables (including `jwks`) and is called by the tests. The exact generated schema is saved as `db/schema.sql`.

Local setup (already done for verification):

```powershell
npx wrangler d1 execute learn-mcp-step-04-auth --local --file=db/schema.sql
```

Production setup, after you have created the real database and pasted its ID into `wrangler.jsonc`:

```powershell
npx wrangler d1 execute learn-mcp-step-04-auth --remote --file=db/schema.sql
```

Never expose a public migration endpoint. Ordinary D1 warnings such as "Field scopes ... has a different type in the database. Expected string[] but got TEXT" are expected for Better Auth's SQLite JSON encoding and do not fail requests.

## Client registration (deferred)

Claude and ChatGPT connector registration is deferred until production deployment, as agreed. Claude uses `oauth_dcr` or CIMD; ChatGPT supports custom MCP servers with OAuth. Register the connector at your deployed `/mcp` URL with their documented callback URIs (Claude: `https://claude.ai/api/mcp/auth_callback`). CIMD is **not enabled**: Workers needs an SSRF-safe metadata transport that resolves the hostname once, rejects RFC 6890 special-use addresses, pins the connection and refuses redirects. The bundled `@better-auth/cimd/node` transport cannot run in Workers, and falling back to `fetch` after a DNS check would still be vulnerable to DNS rebinding. DCR is enabled only as the explicit backward-compatible fallback (`allowDynamicClientRegistration`, `allowUnauthenticatedClientRegistration`, `clientRegistrationDefaultApplicationType: "infer"`, narrow default scopes, `refreshTokenReuseInterval: 0`). This is a known security limitation to revisit before production.

Enterprise-Managed Authorization / ID-JAG is not implemented: it needs a client's IdP and a token-exchange policy (check issuer, keys, audience, expiry, map subject/email to a user and company, then issue your own token).

## SSO (optional, not built)

No test identity provider is available, so `@better-auth/sso` is skipped. It remains an optional step-04 enhancement: a company could link its OIDC/SAML provider so staff sign in with their company account; our own authorization rules would still decide what they may do.

## Security review

- Tokens are verified by `requireMcpAuth` against the authorization server's JWKS, checking signature, issuer, audience and expiry; opaque tokens are rejected.
- `legacy: "reject"` refuses session-oriented 2025-era clients.
- The company is derived from the verified user's membership, never from tool input. Membership and role are re-read from D1 on every call.
- Keys are tenant-scoped; a guessed note ID from another user returns the same "not found" error.
- Secrets are in environment variables; only `.dev.vars.example` is committed. Please rotate any secret you accidentally share.
- Redirect URIs are exact-match by Better Auth; the custom pages verify the signed OAuth query through Better Auth's endpoints.

## How to run and check

```powershell
npm install
npm run typecheck
npm test
npm run dev      # http://localhost:8787/mcp
```

## Not done here

Deployment, real D1 ID, real secrets, connector registration, screenshots, project defence, tagging and pushing are manual and require your approval. No commits or deploys were made.
