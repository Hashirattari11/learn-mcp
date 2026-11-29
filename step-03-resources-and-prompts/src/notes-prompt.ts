import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { NOTE_TAGS } from "./notes-store";

/**
 * One user-picked message template. It has no side effects: it only builds
 * messages that point the model at the notes tools and note:// resources.
 */
export function registerNotesPrompt(server: McpServer): void {
  server.registerPrompt(
    "summarize_notes",
    {
      title: "Summarize account notes",
      description:
        "Prepare a short summary of account notes, optionally limited to one tag. The user picks this prompt; it does not change any data.",
      argsSchema: {
        tag: z
          .enum([...NOTE_TAGS])
          .optional()
          .describe("Limit the summary to this tag. Omit to summarize all notes."),
      },
    },
    ({ tag }) => {
      const scope = tag === undefined ? "all account notes" : `${tag} account notes`;
      return {
        messages: [
          {
            role: "user" as const,
            content: {
              type: "text" as const,
              text:
                `Summarize ${scope} for the sales team. ` +
                `Use list_notes${tag === undefined ? "" : ` with tag=${tag}`} to discover note IDs, ` +
                "then read the relevant note:// resources (or call get_note) for full text. " +
                "Write a short summary with the key follow-ups and cite the note IDs you used.",
            },
          },
        ],
      };
    },
  );
}
