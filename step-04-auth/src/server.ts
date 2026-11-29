import { McpServer } from "@modelcontextprotocol/server";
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
        "This signed-in server manages account notes. list_notes, get_note, create_note and delete_note are scoped to your user and company. Only admins may call list_company_members. note:// resources are chosen by the host; summarize_notes is chosen by the user.",
    },
  );

  registerNotesTools(server, ctx, db);
  registerNotesResources(server, ctx);
  registerNotesPrompt(server);
  return server;
}
