import {
  ResourceNotFoundError,
  ResourceTemplate,
  type McpServer,
} from "@modelcontextprotocol/server";
import { env } from "cloudflare:workers";
import { NOTE_ID_PATTERN, listNotes, readNote } from "./notes-store";
import type { TenantContext } from "./tenant";

export function noteUri(id: string): string {
  return `note://${id}`;
}

/** Notes stay scoped to the signed-in user and their company. */
export function registerNotesResources(server: McpServer, ctx: TenantContext): void {
  server.registerResource(
    "account_note",
    new ResourceTemplate("note://{id}", {
      list: async () => {
        const result = await listNotes(ctx, env.NOTES, undefined, 100);
        return {
          resources: result.notes.map((note) => ({
            uri: noteUri(note.id),
            name: note.title,
            title: note.title,
            description: `Your account note (${note.tag}), updated ${note.updatedAt}`,
            mimeType: "text/plain",
          })),
        };
      },
      complete: {
        id: async (value: string) => {
          const result = await listNotes(ctx, env.NOTES, undefined, 100);
          return result.notes.map((note) => note.id).filter((id) => id.startsWith(value));
        },
      },
    }),
    {
      title: "My account note",
      description: "One of the signed-in user's account notes, attached by the host.",
      mimeType: "text/plain",
    },
    async (uri, variables) => {
      const raw = variables.id;
      const id = Array.isArray(raw) ? raw[0] : raw;
      if (id === undefined || !NOTE_ID_PATTERN.test(id)) {
        throw new ResourceNotFoundError(uri.href, `Invalid note ID: ${id ?? "(missing)"}`);
      }
      const note = await readNote(ctx, env.NOTES, id);
      if (note === null) {
        throw new ResourceNotFoundError(
          uri.href,
          `Note ${id} was not found. Use resources/list to find your valid URIs.`,
        );
      }
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "text/plain",
            text: `${note.title}\n\n${note.body}\n\nTag: ${note.tag}\nUpdated: ${note.updatedAt}`,
          },
        ],
      };
    },
  );
}
