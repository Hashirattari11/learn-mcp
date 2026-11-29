import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { registerNotesTools } from "./notes-tools";

/**
 * Build a fresh MCP server for a single request. Nothing about a request is
 * kept on the module: the notes themselves live in Workers KV, which every
 * copy of the Worker can read.
 */
export function createServer(): McpServer {
  const server = new McpServer(
    { name: "stockroom-step-02", version: "1.0.0" },
    {
      instructions:
        "This server manages account notes for sales reps. Use list_notes to discover note IDs before get_note or delete_note.",
    },
  );

  registerNotesTools(server);
  return server;
}

// One handler for the lifetime of the Worker; the factory above runs per request.
const handler = createMcpHandler(createServer);

export default {
  fetch(request: Request, env: unknown, ctx: ExecutionContext): Promise<Response> {
    return handler(request, env, ctx);
  },
} satisfies ExportedHandler;
