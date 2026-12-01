import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

/**
 * Step 01 capabilities, now available behind the Step 04 auth gate.
 *
 * These tools are stateless and need no tenant data, but they are still
 * registered per request inside the authenticated server so every caller is
 * verified first. They do not read or write any company data.
 */
export function registerHelloTools(server: McpServer): void {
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
      content: [{ type: "text" as const, text: `Hello, ${name}! Welcome to Stockroom.` }],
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
      const zone = timezone?.trim() || "UTC";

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
        content: [{ type: "text" as const, text: `Current time in ${zone}: ${formatted}` }],
        structuredContent: { timezone: zone, time: formatted },
      };
    },
  );
}