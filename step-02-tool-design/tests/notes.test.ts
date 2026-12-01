import { env } from "cloudflare:workers";
import {
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { describe, expect, it } from "vitest";
import worker from "../src/index";

interface ToolInfo {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: { required?: string[]; properties?: Record<string, unknown> };
  outputSchema?: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean };
}

interface NoteShape {
  id: string;
  title: string;
  body: string;
  tag: string;
  createdAt: string;
  updatedAt: string;
}

interface RpcResponse {
  result?: {
    content?: Array<{ type: string; text?: string }>;
    structuredContent?: Record<string, unknown>;
    isError?: boolean;
    tools?: ToolInfo[];
  };
  error?: { code: number; message: string };
}

const endpoint = "http://localhost:8787/mcp";
const protocolVersion = "2026-07-28";
let requestId = 0;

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
            name: "step-02-test-client",
            version: "1.0.0",
          },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });
}

function toolCall(tool: string, args: Record<string, unknown>): Request {
  return rpcRequest("tools/call", { name: tool, arguments: args }, tool);
}

async function call(request: Request): Promise<RpcResponse> {
  const ctx = createExecutionContext();
  const response = await worker.fetch(request, env, ctx);
  await waitOnExecutionContext(ctx);
  expect(response.ok).toBe(true);

  const contentType = response.headers.get("content-type") ?? "";
  const body = await response.text();
  if (contentType.includes("application/json")) {
    return JSON.parse(body) as RpcResponse;
  }
  const dataLines = body
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim());
  const last = dataLines.at(-1);
  if (!last) throw new Error(`No JSON-RPC message in response: ${body}`);
  return JSON.parse(last) as RpcResponse;
}

function textOf(payload: RpcResponse): string {
  return payload.result?.content?.[0]?.text ?? payload.error?.message ?? "";
}

function isFailure(payload: RpcResponse): boolean {
  return payload.result?.isError === true || payload.error !== undefined;
}

async function createNote(
  title: string,
  body: string,
  tag?: string,
): Promise<NoteShape> {
  const args: Record<string, unknown> = { title, body };
  if (tag !== undefined) args.tag = tag;
  const payload = await call(toolCall("create_note", args));
  expect(isFailure(payload)).toBe(false);
  return payload.result?.structuredContent?.note as NoteShape;
}

describe("Step 02 notes toolset", () => {
  it("exposes four well-designed tools and no badly designed one", async () => {
    const payload = await call(rpcRequest("tools/list", {}));
    const tools = payload.result?.tools ?? [];

    expect(tools.map((tool) => tool.name)).toEqual([
      "list_notes",
      "get_note",
      "create_note",
      "delete_note",
    ]);

    for (const tool of tools) {
      expect(tool.title).toBeTruthy();
      expect(tool.description && tool.description.length > 20).toBe(true);
      expect(tool.outputSchema).toBeDefined();
      for (const key of ["readOnlyHint", "destructiveHint"] as const) {
        expect(typeof tool.annotations?.[key]).toBe("boolean");
      }
    }

    expect(tools.find((t) => t.name === "list_notes")?.annotations?.readOnlyHint).toBe(true);
    expect(tools.find((t) => t.name === "get_note")?.annotations?.readOnlyHint).toBe(true);
    expect(tools.find((t) => t.name === "delete_note")?.annotations?.destructiveHint).toBe(true);
    expect(tools.find((t) => t.name === "create_note")?.inputSchema?.required).toContain("title");
    expect(tools.some((t) => t.name === "do")).toBe(false);
  });

  it("persists a note in KV across two separate requests", async () => {
    const created = await createNote("Call Karachi Foods", "Wants a price list on Friday.", "customer");
    expect(created.id).toMatch(/^note_/);

    // A different request, handled by a freshly built server, reads it back.
    const read = await call(toolCall("get_note", { id: created.id }));
    expect(isFailure(read)).toBe(false);

    const note = read.result?.structuredContent?.note as NoteShape;
    expect(note.id).toBe(created.id);
    expect(note.title).toBe("Call Karachi Foods");
    expect(note.body).toBe("Wants a price list on Friday.");
    expect(note.tag).toBe("customer");
    expect(textOf(read)).toContain(created.id);
  });

  it("get_note puts the body and timestamps in the text summary too", async () => {
    const created = await createNote(
      "Full note summary",
      "Body that clients must see in text content.",
      "sales",
    );

    const read = await call(toolCall("get_note", { id: created.id }));
    expect(isFailure(read)).toBe(false);

    const summary = textOf(read);
    expect(summary).toContain(created.id);
    expect(summary).toContain("Full note summary");
    expect(summary).toContain("sales");
    expect(summary).toContain("Body that clients must see in text content.");
    expect(summary).toContain(created.createdAt);
    expect(summary).toContain(created.updatedAt);
  });

  it("lists notes with a structured result and a short text summary", async () => {
    const created = await createNote("Follow up Lahore Traders", "Send the updated catalogue.", "follow_up");

    const payload = await call(toolCall("list_notes", { tag: "follow_up", limit: 5 }));
    expect(isFailure(payload)).toBe(false);

    const notes = payload.result?.structuredContent?.notes as NoteShape[];
    expect(notes.length).toBeGreaterThan(0);
    expect(notes.every((note) => note.tag === "follow_up")).toBe(true);
    expect(notes.some((note) => note.id === created.id)).toBe(true);
    expect(payload.result?.structuredContent?.count).toBe(notes.length);
    expect(textOf(payload)).toContain("note(s)");
  });

  it("deletes a note and returns recoverable errors afterwards", async () => {
    const created = await createNote("Delete me", "Temporary note.", "other");

    const deleted = await call(toolCall("delete_note", { id: created.id }));
    expect(isFailure(deleted)).toBe(false);
    expect(deleted.result?.structuredContent?.deleted).toBe(true);

    const missing = await call(toolCall("get_note", { id: created.id }));
    expect(isFailure(missing)).toBe(true);
    expect(textOf(missing)).toContain("was not found");
    expect(textOf(missing)).toContain("list_notes");

    const again = await call(toolCall("delete_note", { id: created.id }));
    expect(isFailure(again)).toBe(true);
    expect(textOf(again)).toContain("nothing was deleted");
  });

  it("returns recoverable errors for invalid input", async () => {
    const badId = await call(toolCall("get_note", { id: "not-a-note-id" }));
    expect(isFailure(badId)).toBe(true);
    expect(textOf(badId)).toContain("not a valid note ID");

    const emptyTitle = await call(
      toolCall("create_note", { title: "", body: "Some body" }),
    );
    expect(isFailure(emptyTitle)).toBe(true);
  });

  it("handles 20 concurrent writes without losing or mixing notes", async () => {
    const created = await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        createNote(`Concurrent ${index}`, `Body ${index}`, "sales"),
      ),
    );

    const ids = created.map((note) => note.id);
    expect(new Set(ids).size).toBe(20);

    const listed = await call(toolCall("list_notes", { tag: "sales", limit: 100 }));
    const notes = listed.result?.structuredContent?.notes as NoteShape[];
    for (const id of ids) {
      expect(notes.some((note) => note.id === id)).toBe(true);
    }
  });
});
