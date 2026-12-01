import { env } from "cloudflare:workers";
import {
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { describe, expect, it } from "vitest";
import worker from "../src/index";

interface RpcResponse {
  result?: {
    content?: Array<{ type: string; text?: string }>;
    structuredContent?: Record<string, unknown>;
    isError?: boolean;
  };
  error?: { code: number; message: string };
}

const endpoint = "http://localhost:8787/mcp";

/**
 * Build a protocol-correct tools/call request. The 2026-07-28 spec requires
 * the protocol version in both the header and `_meta`, plus the Mcp-Method
 * and Mcp-Name headers that mirror the body.
 */
function toolCall(tool: string, args: Record<string, unknown>, id: number): Request {
  const protocolVersion = "2026-07-28";
  return new Request(endpoint, {
    method: "POST",
    headers: {
      host: "localhost:8787",
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": protocolVersion,
      "mcp-method": "tools/call",
      "mcp-name": tool,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: {
        name: tool,
        arguments: args,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": protocolVersion,
          "io.modelcontextprotocol/clientInfo": {
            name: "step-01-test-client",
            version: "1.0.0",
          },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });
}

async function readRpc(response: Response): Promise<RpcResponse> {
  const contentType = response.headers.get("content-type") ?? "";
  const body = await response.text();

  if (contentType.includes("application/json")) {
    return JSON.parse(body) as RpcResponse;
  }

  // The handler may answer with a streamable-HTTP event stream. The final
  // JSON-RPC message is on the last `data:` line.
  const dataLines = body
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim());
  const last = dataLines.at(-1);
  if (!last) {
    throw new Error(`No JSON-RPC message in response: ${body}`);
  }
  return JSON.parse(last) as RpcResponse;
}

async function call(request: Request): Promise<Response> {
  const ctx = createExecutionContext();
  const response = await worker.fetch(request, env, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

describe("stateless MCP server", () => {
  it("answers 20 concurrent greet calls with each caller's own name", async () => {
    const names = Array.from({ length: 20 }, (_, index) => `Rep-${index}`);

    const responses = await Promise.all(
      names.map((name, index) => call(toolCall("greet", { name }, index + 1))),
    );

    for (const [index, response] of responses.entries()) {
      expect(response.ok).toBe(true);
      const payload = await readRpc(response);
      expect(payload.error).toBeUndefined();
      const text = payload.result?.content?.[0]?.text ?? "";
      // Exact match proves the response came from this request alone: a shared
      // module-level McpServer could return another caller's name here.
      expect(text).toBe(`Hello, ${names[index]}! Welcome to Stockroom.`);
    }
  });

  it("returns the current time for a valid timezone", async () => {
    const response = await call(
      toolCall("get_time", { timezone: "Asia/Karachi" }, 100),
    );

    expect(response.ok).toBe(true);
    const payload = await readRpc(response);
    expect(payload.result?.isError).toBeUndefined();
    expect(payload.result?.structuredContent?.timezone).toBe("Asia/Karachi");
    expect(payload.result?.content?.[0]?.text).toContain("Current time in Asia/Karachi");
  });

  it("ignores leading and trailing whitespace around a timezone", async () => {
    const response = await call(
      toolCall("get_time", { timezone: "  Europe/London  " }, 101),
    );

    expect(response.ok).toBe(true);
    const payload = await readRpc(response);
    expect(payload.result?.isError).toBeUndefined();
    expect(payload.result?.structuredContent?.timezone).toBe("Europe/London");
    expect(payload.result?.content?.[0]?.text).toContain("Current time in Europe/London");
  });

  it("treats a whitespace-only timezone as omitted and uses UTC", async () => {
    const response = await call(
      toolCall("get_time", { timezone: "   " }, 102),
    );

    expect(response.ok).toBe(true);
    const payload = await readRpc(response);
    expect(payload.result?.isError).toBeUndefined();
    expect(payload.result?.structuredContent?.timezone).toBe("UTC");
  });

  it("returns a recoverable error for an unknown timezone", async () => {
    const response = await call(
      toolCall("get_time", { timezone: "Not/AZone" }, 99),
    );

    expect(response.ok).toBe(true);
    const payload = await readRpc(response);
    const text = payload.result?.content?.[0]?.text ?? "";
    expect(text).toContain("not a valid IANA timezone");
  });
});
