import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

/**
 * Deliberately BAD tool design, kept only for the before/after comparison in
 * tool-design-comparison.md. This function is never called by the Worker.
 *
 * Problems on purpose: vague name `do`, no title, a one-word description that
 * says nothing about what it does or returns, a loose `z.any()` schema, no
 * annotations, no output schema and no useful errors.
 */
export function registerBadNoteTool(server: McpServer): void {
  server.registerTool(
    "do",
    {
      description: "Handles notes.",
      inputSchema: { input: z.any() },
    },
    async ({ input }) => ({
      content: [{ type: "text" as const, text: JSON.stringify(input) }],
    }),
  );
}
