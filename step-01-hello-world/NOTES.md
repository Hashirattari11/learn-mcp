# Step 01 — Hello World: A Minimal Remote MCP Server

**Live `/mcp` URL:** _to be filled in after deployment to my own Cloudflare account_.

## What this step builds

A stateless remote MCP server on Cloudflare Workers. It serves `/mcp` with
Cloudflare's `createMcpHandler` from `agents/mcp/server` and MCP SDK v2. Two
tools are registered: `greet` (required `name`) and `get_time` (optional IANA
`timezone`). The handler is created once at module level; the `McpServer` is
built fresh inside a factory for every request, so no request data is kept in
the Worker's memory.

## How to run it locally

From this folder:

```powershell
npm install
npm run dev
```

The local endpoint is `http://localhost:8787/mcp`. Point the MCP Inspector at
that URL (transport: Streamable HTTP) to list and call the tools.

## How to check types and tests

```powershell
npm run typecheck   # wrangler types && tsc --noEmit
npm test            # Vitest with the Cloudflare Workers test pool
```

The concurrency test sends 20 simultaneous `tools/call` requests to `greet`
with different names and asserts that every response contains only its own
name. That is the proof that the server keeps no state between requests.

## How to deploy

```powershell
npx wrangler login
npm run deploy
```

Wrangler prints the public URL, for example
`https://learn-mcp-step-01.<your-subdomain>.workers.dev`. The MCP endpoint is
that URL plus `/mcp`. Deployment has not been run yet and needs your approval.

## What needs an account

- A Cloudflare account (free plan) for `wrangler login` and `wrangler deploy`.
- Claude Desktop / claude.ai and ChatGPT to test the connector end to end.

No API keys or secrets are needed for this step. `.dev.vars.example` is a
placeholder; never commit a real `.dev.vars`.

## Toolchain note

The bootcamp asks for `compatibility_date` set to the day the step is created
(2026-11-30). Both the installed Wrangler and the Workers Vitest plugin bundle
`workerd` 1.20261127.1, which rejects any compatibility date after 2026-11-27
with `ERR_FUTURE_COMPATIBILITY_DATE`. This step therefore uses `2026-11-27`, the
newest date the local runtime supports, so `npm run dev` and `npm test` work.
Bump the date to 2026-11-30 once the toolchain ships a newer `workerd`. Node.js
compatibility is on by default from 2026-08-04, so no `nodejs_compat` flag is
needed at either date.
