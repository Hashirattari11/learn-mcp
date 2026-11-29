import type { McpServer } from "@modelcontextprotocol/server";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { notifyResourcesChanged } from "./notifications";
import {
  NOTE_ID_PATTERN,
  NOTE_TAGS,
  deleteNote,
  listNotes,
  newNoteId,
  noteSchema,
  readNote,
  writeNote,
} from "./notes-store";
import { isAdmin, type TenantContext } from "./tenant";

type ToolResponse = {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

function ok(summary: string, data: Record<string, unknown>): ToolResponse {
  return { content: [{ type: "text", text: summary }], structuredContent: data };
}

function fail(message: string): ToolResponse {
  return { content: [{ type: "text", text: message }], isError: true };
}

function validationFailure(issues: string[]): ToolResponse {
  return fail(`Invalid arguments: ${issues.join("; ")}. Check the tool schema and try again.`);
}

const noteShape = {
  id: z
    .string()
    .min(1)
    .max(100)
    .describe("Note ID beginning with `note_`. Get it from list_notes or create_note."),
};

const createShape = {
  title: z.string().min(1).max(120).describe("Short subject for the account note."),
  body: z.string().min(1).max(4000).describe("What happened and what should happen next."),
  tag: z
    .enum([...NOTE_TAGS])
    .default("other")
    .describe("Category: customer, follow_up, sales, inventory or other."),
};

const listShape = {
  tag: z.enum([...NOTE_TAGS]).optional().describe("Only return notes with this tag."),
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

export function registerNotesTools(
  server: McpServer,
  ctx: TenantContext,
  db: D1Database,
): void {
  const kv = (): KVNamespace => env.NOTES;

  server.registerTool(
    "list_notes",
    {
      title: "List my account notes",
      description:
        "List only the signed-in user's account notes, newest first, optionally filtered by tag. Returns note IDs for get_note or delete_note. Use get_note for full text. This tool never changes data.",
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
      if (!parsed.success) return validationFailure(parsed.error.issues.map((i) => i.message));
      const result = await listNotes(ctx, kv(), parsed.data.tag, parsed.data.limit);
      return ok(
        result.truncated
          ? `Showing ${result.notes.length} of your newest notes (more exist).`
          : `Found ${result.notes.length} of your note(s).`,
        { notes: result.notes, count: result.notes.length, truncated: result.truncated },
      );
    },
  );

  server.registerTool(
    "get_note",
    {
      title: "Get one of my account notes",
      description:
        "Fetch one of the signed-in user's notes in full by ID. Use list_notes when you only know a title or tag. This tool never changes data.",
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
      if (!parsed.success) return validationFailure(parsed.error.issues.map((i) => i.message));
      if (!NOTE_ID_PATTERN.test(parsed.data.id)) {
        return fail(`"${parsed.data.id}" is not a valid note ID. Use list_notes to find IDs.`);
      }
      const note = await readNote(ctx, kv(), parsed.data.id);
      if (note === null) {
        return fail(`Note ${parsed.data.id} was not found. Use list_notes to find valid IDs.`);
      }
      return ok(`Note ${note.id} (${note.tag}): ${note.title}`, { note });
    },
  );

  server.registerTool(
    "create_note",
    {
      title: "Create my account note",
      description:
        "Create a new note for the signed-in user. Returns the new ID for get_note or delete_note. Use list_notes to see existing notes.",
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
      if (!parsed.success) return validationFailure(parsed.error.issues.map((i) => i.message));
      const now = new Date().toISOString();
      const note = {
        id: newNoteId(),
        title: parsed.data.title,
        body: parsed.data.body,
        tag: parsed.data.tag,
        createdAt: now,
        updatedAt: now,
      };
      await writeNote(ctx, kv(), note);
      notifyResourcesChanged();
      return ok(`Created note ${note.id} (${note.tag}): ${note.title}`, { note });
    },
  );

  server.registerTool(
    "delete_note",
    {
      title: "Delete my account note",
      description:
        "Permanently delete one of the signed-in user's notes by ID. Find the ID with list_notes first. This cannot be undone.",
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
      if (!parsed.success) return validationFailure(parsed.error.issues.map((i) => i.message));
      if (!NOTE_ID_PATTERN.test(parsed.data.id)) {
        return fail(`"${parsed.data.id}" is not a valid note ID. Use list_notes to find IDs.`);
      }
      const existing = await readNote(ctx, kv(), parsed.data.id);
      if (existing === null) {
        return fail(`Note ${parsed.data.id} was not found, so nothing was deleted.`);
      }
      await deleteNote(ctx, kv(), parsed.data.id);
      notifyResourcesChanged();
      return ok(`Deleted note ${parsed.data.id}.`, { id: parsed.data.id, deleted: true });
    },
  );

  server.registerTool(
    "list_company_members",
    {
      title: "List company members (admin only)",
      description:
        "List the members of the signed-in user's own company with their roles. Admins and owners may call this; members receive a 403-style error. No company ID is accepted as input.",
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      outputSchema: {
        members: z.array(
          z.object({ name: z.string(), email: z.string(), role: z.string() }),
        ),
      },
    },
    async () => {
      if (!isAdmin(ctx)) {
        return fail(
          "403 Forbidden: listing company members requires the admin or owner role in your company.",
        );
      }
      const result = await db
        .prepare(
          'SELECT u."name" AS name, u."email" AS email, m."role" AS role FROM "member" m JOIN "user" u ON u."id" = m."userId" WHERE m."organizationId" = ? ORDER BY m."createdAt" ASC LIMIT 100',
        )
        .bind(ctx.orgId)
        .all<{ name: string; email: string; role: string }>();
      const members = result.results ?? [];
      return ok(`${members.length} member(s) in your company.`, { members });
    },
  );
}
