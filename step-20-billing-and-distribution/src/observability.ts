import type { McpServer } from "@modelcontextprotocol/server";

export type ToolLog = {
  event: "tool_call";
  tool: string;
  userId: string;
  orgId: string;
  durationMs: number;
  ok: boolean;
  errorType?: string;
  ts: string;
};

function safeErrorType(error: unknown): string {
  if (error instanceof Error) return error.name || "Error";
  return "UnknownError";
}

/** Emit structured JSON log. Never include secrets or full personal data. */
export function logToolCall(entry: ToolLog): void {
  console.log(JSON.stringify(entry));
}

/**
 * Wrap McpServer.registerTool to log every tool call as structured JSON.
 * This covers code correctness observability; model-selection evals are separate.
 */
export function instrumentServer(server: McpServer, ctx: { userId: string; orgId: string }): void {
  const anyServer = server as unknown as { registerTool: (...args: any[]) => any };
  const original = anyServer.registerTool.bind(server);
  anyServer.registerTool = (name: string, config: any, handler: any) => {
    const wrapped = async (...args: any[]) => {
      const start = Date.now();
      try {
        const result = await handler(...args);
        const isError = !!result?.isError;
        logToolCall({
          event: "tool_call",
          tool: name,
          userId: ctx.userId,
          orgId: ctx.orgId,
          durationMs: Date.now() - start,
          ok: !isError,
          errorType: isError ? "ToolError" : undefined,
          ts: new Date().toISOString(),
        });
        return result;
      } catch (error) {
        logToolCall({
          event: "tool_call",
          tool: name,
          userId: ctx.userId,
          orgId: ctx.orgId,
          durationMs: Date.now() - start,
          ok: false,
          errorType: safeErrorType(error),
          ts: new Date().toISOString(),
        });
        throw error;
      }
    };
    return original(name, config, wrapped);
  };
}
