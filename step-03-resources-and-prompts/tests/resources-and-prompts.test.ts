import { env } from "cloudflare:workers";
import {
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { describe, expect, it } from "vitest";
import worker from "../src/index";
import { setResourcesNotifier } from "../src/notifications";

interface ResourceInfo {
  uri: string;
  name: string;
  title?: string;
  description?: string;
  mimeType?: string;
}

interface PromptInfo {
  name: string;
  title?: string;
  description?: string;
  arguments?: Array<{ name: string; required?: boolean }>;
}

interface RpcResponse {
  result?: {
    resources?: ResourceInfo[];
    resourceTemplates?: Array<{ uriTemplate: string; name: string }>;
    prompts?: PromptInfo[];
    messages?: Array<{
      role: string;
      content: { type: string; text?: string };
    }>;
    content?: Array<{ type: string; text?: string }>;
    contents?: Array<{ uri?: string; mimeType?: string; text?: string }>;
    structuredContent?: Record<string, unknown>;
    isError?: boolean;
  };
  error?: { code: number; message: string };
}

const endpoint = "http://localhost:8787/mcp";
const protocolVersion = "2026-07-28";
let requestId = 100;

function rpcRequest(
  method: string,
  params: Record<string, unknown>,
  name?: string,
): Request {
  const headers: Record<string, string> = {
    host: "localhost:8787",
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "mcp-protocol-version": protocolVersion,
    "mcp-method": method,
  };
  if (name !== undefined) headers["mcp-name"] = name;

  return new Request(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: ++requestId,
      method,
      params: {
        ...params,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": protocolVersion,
          "io.modelcontextprotocol/clientInfo": {
            name: "step-03-test-client",
            version: "1.0.0",
          },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });
}

async function call(request: Request): Promise<{ status: number; payload: RpcResponse }> {
  const ctx = createExecutionContext();
  const response = await worker.fetch(request, env, ctx);
  await waitOnExecutionContext(ctx);
  const contentType = response.headers.get("content-type") ?? "";
  const body = await response.text();
  let payload: RpcResponse;
  if (contentType.includes("application/json")) {
    payload = JSON.parse(body) as RpcResponse;
  } else {
    const lines = body
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim());
    const last = lines.at(-1);
    if (!last) throw new Error(`No JSON-RPC message in response: ${body}`);
    payload = JSON.parse(last) as RpcResponse;
  }
  return { status: response.status, payload };
}

async function createNote(title: string, tag: string): Promise<string> {
  const { payload } = await call(
    rpcRequest(
      "tools/call",
      {
        name: "create_note",
        arguments: { title, body: "Body for resource test.", tag },
      },
      "create_note",
    ),
  );
  return (payload.result?.structuredContent?.note as { id: string }).id;
}

describe("Step 03: notes as resources", () => {
  it("lists each note as a note:// resource", async () => {
    const id = await createNote("Resource note", "customer");

    const { status, payload } = await call(rpcRequest("resources/list", {}));
    expect(status).toBe(200);
    const resources = payload.result?.resources ?? [];
    expect(resources.some((resource) => resource.uri === `note://${id}`)).toBe(true);
    const noteResource = resources.find((resource) => resource.uri === `note://${id}`);
    expect(noteResource?.name).toBe("Resource note");
    expect(noteResource?.mimeType).toBe("text/plain");
  });

  it("registers a note://{id} resource template", async () => {
    const { payload } = await call(rpcRequest("resources/templates/list", {}));
    const templates = payload.result?.resourceTemplates ?? [];
    expect(templates.some((template) => template.uriTemplate === "note://{id}")).toBe(true);
  });

  it("returns the note text from resources/read", async () => {
    const id = await createNote("Read as resource", "sales");

    const { status, payload } = await call(
      rpcRequest("resources/read", { uri: `note://${id}` }, `note://${id}`),
    );
    expect(status).toBe(200);
    const contents = payload.result?.contents ?? [];
    const text = contents.map((item) => item.text ?? "").join("\n");
    expect(text).toContain("Read as resource");
    expect(text).toContain("Body for resource test.");
    expect(text).toContain("sales");
  });

  it("reports an error for an unknown resource URI", async () => {
    const { payload } = await call(
      rpcRequest(
        "resources/read",
        { uri: "note://note_00000000-0000-0000-0000-000000000000" },
        "note://note_00000000-0000-0000-0000-000000000000",
      ),
    );
    expect(payload.error !== undefined || payload.result?.isError === true).toBe(true);
  });
});

describe("Step 03: summarize_notes prompt", () => {
  it("lists the prompt with its optional tag argument", async () => {
    const { payload } = await call(rpcRequest("prompts/list", {}));
    const prompts = payload.result?.prompts ?? [];
    const summarize = prompts.find((prompt) => prompt.name === "summarize_notes");
    expect(summarize).toBeDefined();
    expect(summarize?.title).toBeTruthy();
    expect(summarize?.arguments?.some((arg) => arg.name === "tag")).toBe(true);
  });

  it("builds messages that point at the notes tools and resources", async () => {
    const withTag = await call(
      rpcRequest("prompts/get", { name: "summarize_notes", arguments: { tag: "sales" } }, "summarize_notes"),
    );
    const text = withTag.payload.result?.messages?.[0]?.content?.text ?? "";
    expect(text).toContain("list_notes");
    expect(text).toContain("tag=sales");
    expect(text).toContain("note://");

    const withoutTag = await call(
      rpcRequest("prompts/get", { name: "summarize_notes", arguments: {} }, "summarize_notes"),
    );
    const plain = withoutTag.payload.result?.messages?.[0]?.content?.text ?? "";
    expect(plain).toContain("all account notes");
    expect(plain).not.toContain("tag=sales");
  });
});

describe("Step 03: list-changed notification", () => {
  it("signals a resource list change when a note is created or deleted", async () => {
    let changes = 0;
    setResourcesNotifier(() => {
      changes += 1;
    });
    try {
      const id = await createNote("Notification note", "other");
      expect(changes).toBe(1);

      const { payload } = await call(
        rpcRequest(
          "tools/call",
          { name: "delete_note", arguments: { id } },
          "delete_note",
        ),
      );
      expect(payload.result?.structuredContent?.deleted).toBe(true);
      expect(changes).toBe(2);
    } finally {
      setResourcesNotifier(() => {});
    }
  });
});
