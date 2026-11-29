# Step 02 — Designing Good Tools: Notes on Workers KV

**Live `/mcp` URL:** _to be filled in after deployment to my own Cloudflare account_.

## What you will build

The step 1 server refactored into a small notes toolset for Stockroom's sales
reps: `list_notes`, `get_note`, `create_note` and `delete_note`. Notes live in a
Workers KV namespace bound as `NOTES`, never in the Worker's memory. Each tool
has a precise input schema, a short human-readable summary plus structured
content, and annotations that tell the host which calls are safe.

`src/bad-tool.ts` is a deliberately badly designed tool kept only for the
before/after comparison in `tool-design-comparison.md`; it is not registered.

## Why KV instead of memory

Cloudflare can run many copies of a Worker. A note written to a module variable
in one request can vanish when the next request lands on another copy, and the
2026-07-28 MCP spec has no sessions to tie a client to one copy. Workers KV is
shared by all copies, so notes survive between requests. KV is eventually
consistent (up to about a minute between regions), which is fine for notes;
business data moves to Postgres in step 5.

## How annotations are used

`readOnlyHint: true` on `list_notes` and `get_note` lets Claude and ChatGPT auto
approve those calls. `destructiveHint: true` on `delete_note` makes the host show
a confirmation before deleting. `title` and `destructiveHint` are Anthropic
Directory review requirements. Every tool also sets `readOnlyHint`,
`destructiveHint`, `idempotentHint` and `openWorldHint` explicitly, so hosts
never have to assume the worst.

## Creating the KV namespace (one-time, needs your Cloudflare account)

```powershell
npx wrangler kv namespace create NOTES
npx wrangler kv namespace create NOTES --preview
```

Put the two IDs printed by those commands into `wrangler.jsonc`, replacing
`REPLACE_WITH_YOUR_NOTES_NAMESPACE_ID` and
`REPLACE_WITH_YOUR_NOTES_PREVIEW_NAMESPACE_ID`. Local `wrangler dev` and the
tests use a local KV store, so no real namespace is needed to run them.

## How to run, check and deploy

From this folder:

```powershell
npm install
npm run typecheck   # wrangler types && tsc --noEmit
npm test            # Vitest, Workers runtime, KV binding
npm run dev         # http://localhost:8787/mcp
npm run deploy      # only after your approval
```

The tests check the four tools and their annotations, a create/get round trip
in two separate requests (proving KV persistence), tag filtering, deletion and
recoverable errors, and 20 concurrent writes with no lost or mixed notes.

## Five prompts to test tool selection in Claude and ChatGPT

1. "What account notes do we have?" → `list_notes`
2. "Show me the full text of the Karachi Foods note." → `get_note` (with an ID from list_notes)
3. "Record that I called Ali at Karachi Foods; they want a price list on Friday." → `create_note`
4. "Which follow-ups are outstanding?" → `list_notes` with `tag=follow_up`
5. "Delete the note about the old price list." → `delete_note` (after an ID is found)

Confirm in each client that the right tool was chosen, that read calls do not
ask for confirmation, and that the delete call does.

## Toolchain note

As in step 01, `compatibility_date` is `2026-11-27` because the installed
`workerd` 1.20261127.1 rejects later dates. No `nodejs_compat` flag is needed.

## Not done here

Deployment, screenshots, tagging and pushing are manual and require your
approval. No secrets are needed; only `.dev.vars.example` exists.
