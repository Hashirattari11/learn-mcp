import { env } from "cloudflare:workers";
import {
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createAuth, type AuthEnv } from "../src/auth";
import { migrateAuthDatabase } from "../src/db/migrate";
import { handler } from "../src/handler";
import { resolveTenant, type TenantContext } from "../src/tenant";
import worker from "../src/index";

const testEnv = env as unknown as AuthEnv;
const auth = createAuth(testEnv);
const protocolVersion = "2026-07-28";
let requestId = 0;

interface RpcResponse {
  result?: {
    content?: Array<{ type: string; text?: string }>;
    structuredContent?: Record<string, unknown>;
    contents?: Array<{ text?: string }>;
    isError?: boolean;
  };
  error?: { code: number; message: string };
}

async function ensureMigrated(): Promise<void> {
  await migrateAuthDatabase(testEnv);
}

async function signUp(email: string, name: string): Promise<string> {
  const response = await auth.handler(
    new Request("http://localhost:8787/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, name, password: "Passw0rd!Step04" }),
    }),
  );
  expect(response.status).toBe(200);
  const body = (await response.json()) as { user?: { id?: string } };
  const id = body.user?.id;
  expect(id).toBeTruthy();
  return id as string;
}

function toolCall(tool: string, args: Record<string, unknown>): Request {
  return new Request("http://localhost:8787/mcp", {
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
      id: ++requestId,
      method: "tools/call",
      params: {
        name: tool,
        arguments: args,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": protocolVersion,
          "io.modelcontextprotocol/clientInfo": { name: "step-04-tests", version: "1.0.0" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });
}

async function callAs(tenant: TenantContext, request: Request): Promise<RpcResponse> {
  const ctx = createExecutionContext();
  const response = await handler.fetch(request, {
    authInfo: {
      token: "test-token",
      clientId: "test-client",
      scopes: ["mcp:read"],
      extra: { tenant },
    },
  });
  await waitOnExecutionContext(ctx);
  const contentType = response.headers.get("content-type") ?? "";
  const body = await response.text();
  if (contentType.includes("application/json")) return JSON.parse(body) as RpcResponse;
  const lines = body
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim());
  return JSON.parse(lines.at(-1) ?? "{}") as RpcResponse;
}

function textOf(payload: RpcResponse): string {
  return payload.result?.content?.[0]?.text ?? payload.error?.message ?? "";
}

async function createNote(tenant: TenantContext, title: string): Promise<string> {
  const payload = await callAs(
    tenant,
    toolCall("create_note", { title, body: "Body", tag: "customer" }),
  );
  expect(payload.error).toBeUndefined();
  return (payload.result?.structuredContent?.note as { id: string }).id;
}

describe("Step 04: Better Auth and D1", () => {
  it("migrates and creates a personal company on first sign-in", async () => {
    await ensureMigrated();
    const userId = await signUp("alice@example.test", "Alice");

    const tenant = await resolveTenant(testEnv.DB, userId);
    expect(tenant).not.toBeNull();
    expect(tenant?.orgId).toBeTruthy();
    expect(tenant?.role).toBe("admin");

    const tables = await testEnv.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type='table'",
    ).all<{ name: string }>();
    const names = (tables.results ?? []).map((row) => row.name);
    for (const table of ["user", "session", "member", "organization", "oauthClient", "jwks"]) {
      expect(names).toContain(table);
    }
  });

  it("challenges unauthenticated MCP requests and serves discovery metadata", async () => {
    const ctx = createExecutionContext();
    const mcp = await worker.fetch(
      new Request("http://localhost:8787/mcp", {
        method: "POST",
        headers: {
          host: "localhost:8787",
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": protocolVersion,
          "mcp-method": "tools/list",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      }),
      testEnv as unknown as Env,
      ctx,
    );
    await waitOnExecutionContext(ctx);
    expect(mcp.status).toBe(401);
    expect(mcp.headers.get("www-authenticate")).toContain("resource_metadata");

    const discovery = await auth.handler(
      new Request("http://localhost:8787/.well-known/oauth-protected-resource"),
    );
    expect(discovery.status).toBe(200);
    const metadata = (await discovery.json()) as { authorization_servers?: string[] };
    expect(metadata.authorization_servers?.length).toBeGreaterThan(0);
  });

  it("keeps notes scoped to the signed-in user's company", async () => {
    await ensureMigrated();
    const aliceId = await signUp("notes-alice@example.test", "Notes Alice");
    const bobId = await signUp("notes-bob@example.test", "Notes Bob");
    const alice = await resolveTenant(testEnv.DB, aliceId);
    const bob = await resolveTenant(testEnv.DB, bobId);
    expect(alice).not.toBeNull();
    expect(bob).not.toBeNull();

    const noteId = await createNote(alice as TenantContext, "Alice private note");

    const bobRead = await callAs(
      bob as TenantContext,
      toolCall("get_note", { id: noteId }),
    );
    expect(bobRead.result?.isError === true || bobRead.error !== undefined).toBe(true);
    expect(textOf(bobRead)).toContain("was not found");

    const bobList = await callAs(bob as TenantContext, toolCall("list_notes", {}));
    const notes = (bobList.result?.structuredContent?.notes ?? []) as Array<{ id: string }>;
    expect(notes.some((note) => note.id === noteId)).toBe(false);

    const aliceList = await callAs(alice as TenantContext, toolCall("list_notes", {}));
    const own = (aliceList.result?.structuredContent?.notes ?? []) as Array<{ id: string }>;
    expect(own.some((note) => note.id === noteId)).toBe(true);
  });

  it("allows only admins to list company members and re-checks the role", async () => {
    await ensureMigrated();
    const adminId = await signUp("admin@example.test", "Admin");
    const memberId = await signUp("member@example.test", "Member");
    const admin = await resolveTenant(testEnv.DB, adminId);
    expect(admin).not.toBeNull();

    // Add the second user as a plain member of the admin's company.
    await testEnv.DB.prepare(
      'INSERT INTO "member" ("id","organizationId","userId","role","createdAt") VALUES (?,?,?,?,?)',
    )
      .bind(
        `member_${crypto.randomUUID()}`,
        (admin as TenantContext).orgId,
        memberId,
        "member",
        new Date(0).toISOString(),
      )
      .run();

    const member = await resolveTenant(testEnv.DB, memberId);
    expect(member?.role).toBe("member");

    const denied = await callAs(
      member as TenantContext,
      toolCall("list_company_members", {}),
    );
    expect(denied.result?.isError).toBe(true);
    expect(textOf(denied)).toContain("403 Forbidden");

    const allowed = await callAs(
      admin as TenantContext,
      toolCall("list_company_members", {}),
    );
    expect(allowed.result?.isError).toBeUndefined();
    const members = (allowed.result?.structuredContent?.members ?? []) as unknown[];
    expect(members.length).toBeGreaterThan(0);

    // Re-check on every call: promote the member, then the same tool succeeds.
    await testEnv.DB.prepare('UPDATE "member" SET "role" = ? WHERE "userId" = ?')
      .bind("admin", memberId)
      .run();
    const promoted = await resolveTenant(testEnv.DB, memberId);
    const afterPromotion = await callAs(
      promoted as TenantContext,
      toolCall("list_company_members", {}),
    );
    expect(afterPromotion.result?.isError).toBeUndefined();
  });

  it("rebuilds oauth_query from the signed authorize redirect", async () => {
    // Better Auth redirects to /sign-in with signed params directly in the
    // query string, not in an oauth_query param. The page must forward them
    // whole or the OAuth flow silently drops back to /.
    const ctx = createExecutionContext();
    const response = await worker.fetch(
      new Request("http://localhost:8787/sign-in?response_type=code&client_id=abc&sig=signed", {
        headers: { host: "localhost:8787" },
      }),
      env,
      ctx,
    );
    await waitOnExecutionContext(ctx);
    const html = await response.text();
    expect(html).toContain("params.get('oauth_query') || params.toString()");
  });

  it("navigates to Better Auth's url, shows server errors and supports sign-out", async () => {
    const ctx = createExecutionContext();
    const response = await worker.fetch(
      new Request("http://localhost:8787/sign-in"),
      env,
      ctx,
    );
    await waitOnExecutionContext(ctx);
    const html = await response.text();

    // `redirect` is a boolean; using it as a URL navigated to /true and broke
    // the browser OAuth flow.
    expect(html).toContain("location.href=data.url||'/'");
    expect(html).not.toContain("location.href=data.redirect");
    expect(html).toContain("data.message||data.code");
    expect(html).toContain("fetch('/api/auth/sign-out',{method:'POST',credentials:'include'})");
  });

  it("reports a missing account as INVALID_EMAIL_OR_PASSWORD, not a server error", async () => {
    await ensureMigrated();
    const response = await auth.handler(
      new Request("http://localhost:8787/api/auth/sign-in/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: new URL(testEnv.BETTER_AUTH_URL).origin,
        },
        body: JSON.stringify({
          email: `missing-${Date.now()}@example.test`,
          password: "Passw0rd!Step04",
          name: "x",
        }),
      }),
    );
    expect(response.status).toBe(401);
    const body = (await response.json()) as { code?: string; message?: string };
    expect(body.code).toBe("INVALID_EMAIL_OR_PASSWORD");
    expect(body.message).toBeTruthy();
  });
});
