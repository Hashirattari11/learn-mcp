# Step 03 — Resources and Prompts: The Other Two MCP Primitives

**Live `/mcp` URL:** _to be filled in after deployment to my own Cloudflare account_.

## What was built

The step 2 notes server, now with all three MCP primitives:

- The four notes **tools** still work (`list_notes`, `get_note`, `create_note`, `delete_note`) and are unchanged in behaviour.
- Each note is also a **resource** at `note://{id}`, listed by `resources/list` and served by `resources/read` with the note's title, body, tag and update time as text. A `note://{id}` resource template is registered, and `resources/list` returns the current notes.
- One **prompt**, `summarize_notes`, with an optional `tag` argument. Its messages tell the model to use `list_notes` and the `note://` resources, then write a short cited summary.
- Creating or deleting a note calls the handler's `notify.resourcesChanged()`, so subscribed clients can refresh their resource list.

## The three primitives and who controls them

| Primitive | Chosen by | Example here |
|---|---|---|
| Tool | The **model** | `list_notes`, `create_note` — the model decides when to call them |
| Resource | The **host app or user** | `note://note_…` — the user attaches a note to the chat |
| Prompt | The **user** | `summarize_notes`, picked from a menu or slash command |

## Tool, resource or prompt? And why

| Feature | Primitive | Reason | Suggested move |
|---|---|---|---|
| Create / delete a note | Tool | Has side effects; the model must decide and the host can confirm deletes | Keep as tools; `delete_note` keeps `destructiveHint` |
| List / get a note | Tool **and** resource | As a tool the model can fetch on demand; as a resource the user can attach it deliberately | Keep both; the read-only tools are cheap and work in every client |
| A note's full text at a stable address | Resource (`note://{id}`) | Reference data changes independently of the conversation and the user chooses when to attach it | Keep; widgets (`ui://`) and skills (`skill://`) later reuse resources |
| "Summarize my notes" | Prompt | A canned workflow the user picks, with one optional argument | Keep for this step, but in step 10 a skill is the better home |

Nothing should move yet. The duplicate read path (tool + resource) is intentional: it teaches the difference and keeps a fallback for clients that do not show resources.

## Why the list-changed notification is limited here

`notify.resourcesChanged()` publishes to open `subscriptions/listen` streams **owned by the same handler instance**. The handler is created once at module level (`src/handler.ts`) so it can own those streams, but Cloudflare runs many isolates and notifications are isolate-local. A client connected to a different isolate will not see it, and a client with no listen stream sees nothing. That is fine for this step: notes are a demo, and the next time the client asks for `resources/list` it gets the current list. Stronger change delivery would need a shared subscription store, which the bootcamp does not require here.

## Why prompts are rarely used today — and how skills differ

MCP prompts are still in the spec and not deprecated, but maintainers say they have mostly fallen out of use. A prompt is picked once by the user and injects a fixed message. A **skill served over MCP** (step 10) is different:

- **Who picks it:** the user picks a prompt; the **model** loads a skill when the task needs it.
- **When it loads:** a prompt is inserted immediately; a skill uses progressive disclosure — short metadata up front, full instructions only when needed.
- **Why it works better across clients:** a skill travels with the server, is versioned beside its tools, and can be served per company by a server that knows its caller. An installed prompt or plugin has to be distributed separately.

## How to run, check and deploy

```powershell
npm install
npm run typecheck   # wrangler types && tsc --noEmit
npm test            # all step-02 and step-03 tests
npm run dev         # http://localhost:8787/mcp
npm run deploy      # only after your approval
```

Before deploying, create the KV namespaces as in step 02 (`npx wrangler kv namespace create NOTES` and `--preview`) and replace the placeholder IDs in `wrangler.jsonc`.

## Manual testing in Claude, ChatGPT and the MCP Inspector

1. Create a note in the chat with `create_note`.
2. Attach it as a resource: in claude.ai / Claude Desktop, open the connector's resource picker and choose the `note://…` resource; in ChatGPT, look under the connector's resources. Confirm the note text appears in the conversation.
3. Run the `summarize_notes` prompt from the connector's prompt/slash menu, once with no tag and once with `tag=sales`.
4. If a client does not show resources or prompts, use the MCP Inspector against `/mcp`: call `resources/list`, `resources/read`, `resources/templates/list`, `prompts/list` and `prompts/get` directly.

## Toolchain note

`compatibility_date` stays at `2026-11-27` because the installed `workerd` 1.20261127.1 rejects later dates. No `nodejs_compat` flag is needed.

## Not done here

Deployment, screenshots, tagging and pushing are manual and require your approval. No secrets are needed; only `.dev.vars.example` exists.
