import {
  ResourceNotFoundError,
  ResourceTemplate,
  type McpServer,
} from "@modelcontextprotocol/server";
import { env } from "cloudflare:workers";
import { NOTE_ID_PATTERN, listNotes, readNote } from "./notes-store";

/** Each note has a stable address the host can choose to attach. */
export function noteUri(id: string): string {
  return `note://${id}`;
}

/**
 * Publish notes as resources. The host, not the model, decides whether to
 * attach one; a tool remains the right primitive when the model should decide.
 */
export function registerNotesResources(server: McpServer): void {
  server.registerResource(
    "account_note",
    new ResourceTemplate("note://{id}", {
      // Required even when undefined: it makes the decision to list explicit.
      list: async () => {
        const result = await listNotes(env.NOTES, undefined, 100);
        return {
          resources: result.notes.map((note) => ({
            uri: noteUri(note.id),
            name: note.title,
            title: note.title,
            description: `Account note (${note.tag}), updated ${note.updatedAt}`,
            mimeType: "text/plain",
          })),
        };
      },
      complete: {
        id: async (value: string) => {
          const result = await listNotes(env.NOTES, undefined, 100);
          return result.notes
            .map((note) => note.id)
            .filter((id) => id.startsWith(value));
        },
      },
    }),
    {
      title: "Account note",
      description:
        "A sales account note. Attach it to the conversation when the user wants its full text.",
      mimeType: "text/plain",
    },
    async (uri, variables) => {
      const raw = variables.id;
      const id = Array.isArray(raw) ? raw[0] : raw;

      if (id === undefined || !NOTE_ID_PATTERN.test(id)) {
        throw new ResourceNotFoundError(uri.href, `Invalid note ID: ${id ?? "(missing)"}`);
      }

      const note = await readNote(env.NOTES, id);
      if (note === null) {
        throw new ResourceNotFoundError(uri.href, `Note ${id} was not found. Use resources/list to find valid URIs.`);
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
