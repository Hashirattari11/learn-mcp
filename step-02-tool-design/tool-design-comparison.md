# Before and after: designing a notes tool

`src/bad-tool.ts` holds a deliberately bad version of a note tool. It is **not**
registered on the server. The real toolset is in `src/notes-tools.ts`.

| Property | Bad: `do` | Good: `create_note`, `list_notes`, `get_note`, `delete_note` |
|---|---|---|
| Name | `do` — vague, collides with anything | Verb + object, so the model can tell four actions apart |
| Description | "Handles notes." — says nothing | Says what it does, what it returns, and which sibling tool to use instead |
| Input schema | `z.any()` — accepts anything | Required fields, length limits, an enum for `tag`, and described parameters |
| Annotations | none — host assumes the worst | `readOnlyHint` on reads, `destructiveHint` on `delete_note`, plus `title` |
| Output | raw `JSON.stringify` with no schema | Short text summary plus `structuredContent` validated by `outputSchema` |
| Errors | throws or returns opaque data | `isError: true` with a next step, e.g. "Use list_notes to find valid note IDs" |
| Granularity | one tool for everything | one tool per action; read and write are separate tools |

## Why the good version gets called correctly more often

- **The description is the contract.** The model never reads our code; it
  picks a tool from its name and description. "List account notes newest
  first… Use get_note for one note's full text" disambiguates two similar
  tools, while "Handles notes." matches almost any request.
- **Schemas are guardrails.** `min`/`max`, `int()`, `z.enum` and a strict ID
  pattern reject bad calls before any work is done. Every parameter has a
  `.describe()` so the model knows what to put there.
- **Annotations let the host act safely.** Claude and ChatGPT can auto-approve
  a `readOnlyHint: true` call and show a confirmation for `destructiveHint:
  true`. With no annotations the host must assume a tool may be dangerous.
- **Structured output plus a text fallback** lets the model use the fields and
  still works in clients that ignore `structuredContent`. Short summaries keep
  the context small.
- **Errors with a next step** turn a dead end into a retry. "Note not found.
  Use list_notes to find valid IDs" is actionable; a thrown exception is not.

## Why KV, not module memory

Cloudflare may run several copies of a Worker. A note written into a module
variable in one request can vanish when the next request lands on another
copy, and the 2026-07-28 MCP spec has no sessions to pin a client to a copy.
Workers KV is shared by every copy, so the notes survive between requests.
KV is eventually consistent (up to about a minute between regions), which is
acceptable for account notes; business data moves to Postgres in step 5.
