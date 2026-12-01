import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

/**
 * Build a fresh MCP server for a single request.
 *
 * The 2026-07-28 MCP spec removed protocol sessions, so nothing about a
 * request may be kept on the module. The handler is created once below, but
 * this factory runs again for every request and registers the tools anew.
 * That lets any copy of the Worker answer any request.
 */
export function createServer(): McpServer {
  const server = new McpServer({
    name: "stockroom-step-01",
    version: "1.0.0",
  });

  server.registerTool(
    "greet",
    {
      title: "Greet a person",
      description:
        "Return a friendly, personal greeting. Use this when the user wants to be welcomed or acknowledged by name.",
      inputSchema: {
        name: z
          .string()
          .min(1)
          .max(100)
          .describe("The name of the person to greet."),
      },
      outputSchema: {
        name: z.string(),
        greeting: z.string(),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ name }) => ({
      content: [
        {
          type: "text" as const,
          text: `Hello, ${name}! Welcome to Stockroom.`,
        },
      ],
      structuredContent: { name, greeting: `Hello, ${name}!` },
    }),
  );

  server.registerTool(
    "get_time",
    {
      title: "Get the current time",
      description:
        "Return the current date and time. Pass an IANA timezone such as Asia/Karachi or Europe/London; omit it to use UTC. Leading and trailing whitespace is ignored. Use this when the user asks what time it is or for the current date.",
      inputSchema: {
        timezone: z
          .string()
          .trim()
          .max(64)
          .optional()
          .describe(
            "Optional IANA timezone name, for example 'Asia/Karachi'. Whitespace is ignored; an empty value means UTC.",
          ),
      },
      outputSchema: {
        timezone: z.string(),
        time: z.string(),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ timezone }) => {
      // Trim again in the handler: a value can arrive from a client that does
      // not honour the schema's trim, and an empty value means "omit it".
      const zone = timezone?.trim() || "UTC";

      // An unknown timezone is a recoverable tool error, not a thrown
      // exception, so the model can retry with a valid value.
      let formatted: string;
      try {
        formatted = new Intl.DateTimeFormat("en-GB", {
          timeZone: zone,
          dateStyle: "full",
          timeStyle: "medium",
        }).format(new Date());
      } catch {
        return {
          content: [
            {
              type: "text" as const,
              text: `"${zone}" is not a valid IANA timezone. Try a name like Asia/Karachi or Europe/London, or omit timezone for UTC.`,
            },
          ],
          isError: true,
        };
      }

      return {
        content: [
          {
            type: "text" as const,
            text: `Current time in ${zone}: ${formatted}`,
          },
        ],
        structuredContent: { timezone: zone, time: formatted },
      };
    },
  );

  return server;
}

// The handler itself is created once at module level. createMcpHandler calls
// createServer() for each request, so no per-request state lives here.
const handler = createMcpHandler(createServer);

export default {
  fetch(request: Request, env: unknown, ctx: ExecutionContext): Promise<Response> {
    return handler(request, env, ctx);
  },
} satisfies ExportedHandler;
