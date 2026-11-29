import { McpServer } from "@modelcontextprotocol/server";
import { registerNotesPrompt } from "./notes-prompt";
import { registerNotesResources } from "./notes-resources";
import { registerNotesTools } from "./notes-tools";

/** Build a fresh MCP server for one request. No request state is kept on the module. */
export function createServer(): McpServer {
  const server = new McpServer(
    { name: "stockroom-step-03", version: "1.0.0" },
    {
      instructions:
        "This server manages account notes. Tools are model-controlled; note:// resources are chosen by the host; the summarize_notes prompt is chosen by the user.",
    },
  );

  registerNotesTools(server);
  registerNotesResources(server);
  registerNotesPrompt(server);
  return server;
}
