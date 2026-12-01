import type { McpServer } from "@modelcontextprotocol/server";
import { env } from "cloudflare:workers";
import { z } from "zod";
import {
  NOTE_ID_PATTERN,
  NOTE_TAGS,
  deleteNote,
  listNotes,
  newNoteId,
  noteSchema,
  readNote,
  writeNote,
  type NoteTag,
} from "./notes-store";

type TextContent = { type: "text"; text: string };
type ToolResponse = {
  content: TextContent[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

function ok(summary: string, data: Record<string, unknown>): ToolResponse {
  return {
    content: [{ type: "text", text: summary }],
    structuredContent: data,
  };
}

/** A tool error is data the model can act on, not a thrown exception. */
function fail(message: string): ToolResponse {
  return { content: [{ type: "text", text: message }], isError: true };
}

function validationFailure(issues: string[]): ToolResponse {
  return fail(
    `Invalid arguments: ${issues.join("; ")}. Check the tool schema and try again.`,
  );
}

/** Every description says what the tool does, what it returns, and what it does not do. */
const noteShape = {
  id: z
    .string()
    .min(1)
    .max(100)
    .describe("Note ID beginning with `note_`. Get it from list_notes or create_note."),
};

const createShape = {
  title: z
    .string()
    .min(1)
    .max(120)
    .describe("Short subject for the note, for example 'Called Ali at Karachi Foods'."),
  body: z
    .string()
    .min(1)
    .max(4000)
    .describe("What happened and what should happen next."),
  tag: z
    .enum([...NOTE_TAGS])
    .default("other")
    .describe(
      "Category: customer, follow_up, sales, inventory or other. Defaults to other.",
    ),
};

const listShape = {
  tag: z
    .enum([...NOTE_TAGS])
    .optional()
    .describe("Only return notes with this tag. Omit to return every tag."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(20)
    .describe("Maximum notes to return, newest first. Hard cap 100."),
};

const noteInput = z.object(noteShape);
const createInput = z.object(createShape);
const listInput = z.object(listShape);

/** Register the four notes tools on a freshly built server. */
export function registerNotesTools(server: McpServer): void {
  // KV is shared by every copy of the Worker. Module memory is not: a later
  // request can be answered by a different isolate and lose anything kept there.
  const kv = (): KVNamespace => env.NOTES;

  server.registerTool(
    "list_notes",
    {
      title: "List account notes",
      description:
        "List account notes newest first, optionally filtered by tag. Returns note IDs, titles, tags and dates, not full bodies. Use get_note for one note's full text. This tool never changes data.",
      inputSchema: listShape,
      outputSchema: {
        notes: z.array(noteSchema),
        count: z.number(),
        truncated: z.boolean(),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ tag, limit }) => {
      const parsed = listInput.safeParse({ tag, limit });
      if (!parsed.success) {
        return validationFailure(parsed.error.issues.map((issue) => issue.message));
      }
      const result = await listNotes(kv(), parsed.data.tag as NoteTag | undefined, parsed.data.limit);
      const summary = result.truncated
        ? `Showing ${result.notes.length} newest notes (more exist). Refine tag or limit to narrow down.`
        : `Found ${result.notes.length} note(s).`;
      return ok(summary, {
        notes: result.notes,
        count: result.notes.length,
        truncated: result.truncated,
      });
    },
  );

  server.registerTool(
    "get_note",
    {
      title: "Get one account note",
      description:
        "Fetch one account note in full by its ID, including title, body, tag and timestamps. Use list_notes when you only know a title or tag. This tool never changes data.",
      inputSchema: noteShape,
      outputSchema: { note: noteSchema },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ id }) => {
      const parsed = noteInput.safeParse({ id });
      if (!parsed.success) {
        return validationFailure(parsed.error.issues.map((issue) => issue.message));
      }
      if (!NOTE_ID_PATTERN.test(parsed.data.id)) {
        return fail(
          `"${parsed.data.id}" is not a valid note ID. Use list_notes to find IDs that start with note_.`,
        );
      }
      const note = await readNote(kv(), parsed.data.id);
      if (note === null) {
        return fail(
          `Note ${parsed.data.id} was not found. Use list_notes to find valid note IDs.`,
        );
      }
      // Clients may render only the text content, so the summary must carry
      // the full note too, exactly as the tool description promises.
      return ok(
        [
          `Note ${note.id}`,
          `Title: ${note.title}`,
          `Tag: ${note.tag}`,
          `Body: ${note.body}`,
          `Created: ${note.createdAt}`,
          `Updated: ${note.updatedAt}`,
        ].join("\n"),
        { note },
      );
    },
  );

  server.registerTool(
    "create_note",
    {
      title: "Create an account note",
      description:
        "Create a new account note for a sales rep, such as a call summary or a follow-up. Returns the new note ID for get_note or delete_note. Use list_notes to see existing notes.",
      inputSchema: createShape,
      outputSchema: { note: noteSchema },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ title, body, tag }) => {
      const parsed = createInput.safeParse({ title, body, tag });
      if (!parsed.success) {
        return validationFailure(parsed.error.issues.map((issue) => issue.message));
      }
      const now = new Date().toISOString();
      const note = {
        id: newNoteId(),
        title: parsed.data.title,
        body: parsed.data.body,
        tag: parsed.data.tag,
        createdAt: now,
        updatedAt: now,
      };
      await writeNote(kv(), note);
      return ok(`Created note ${note.id} (${note.tag}): ${note.title}`, { note });
    },
  );

  server.registerTool(
    "delete_note",
    {
      title: "Delete an account note",
      description:
        "Permanently delete one account note by ID. Find the ID with list_notes first. This cannot be undone; use create_note to make a replacement.",
      inputSchema: noteShape,
      outputSchema: { id: z.string(), deleted: z.boolean() },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ id }) => {
      const parsed = noteInput.safeParse({ id });
      if (!parsed.success) {
        return validationFailure(parsed.error.issues.map((issue) => issue.message));
      }
      if (!NOTE_ID_PATTERN.test(parsed.data.id)) {
        return fail(
          `"${parsed.data.id}" is not a valid note ID. Use list_notes to find IDs that start with note_.`,
        );
      }
      const existing = await readNote(kv(), parsed.data.id);
      if (existing === null) {
        return fail(
          `Note ${parsed.data.id} was not found, so nothing was deleted. Use list_notes to find valid note IDs.`,
        );
      }
      await deleteNote(kv(), parsed.data.id);
      return ok(`Deleted note ${parsed.data.id}.`, {
        id: parsed.data.id,
        deleted: true,
      });
    },
  );
}
