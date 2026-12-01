import { McpServer } from "@modelcontextprotocol/server";
import { registerHelloTools } from "./hello-tools";
import { registerNotesPrompt } from "./notes-prompt";
import { registerNotesResources } from "./notes-resources";
import { registerNotesTools } from "./notes-tools";
import type { TenantContext } from "./tenant";

/**
 * A fresh server per request, built with the tenant resolved from the verified
 * token. No request state is kept on the module.
 */
export function createServer(ctx: TenantContext, db: D1Database): McpServer {
  const server = new McpServer(
    { name: "stockroom-step-04", version: "1.0.0" },
    {
      instructions:
        "This signed-in server manages account notes and small utilities. Tools: greet, get_time, list_notes, get_note, create_note, delete_note (notes are scoped to your user and company), list_company_members (admins only). Resources: note://{id}. Prompts: summarize_notes.",
    },
  );

  registerHelloTools(server);
  registerNotesTools(server, ctx, db);
  registerNotesResources(server, ctx);
  registerNotesPrompt(server);
  return server;
}
