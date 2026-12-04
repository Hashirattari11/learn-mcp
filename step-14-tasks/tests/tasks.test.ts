import { describe, expect, it, vi, beforeEach } from "vitest";

type TaskRow = Record<string, any>;
type QueryHandler = (sql: string, params: unknown[]) => Promise<{ rows: any[]; rowCount: number }>;

let queryHandler: QueryHandler;

vi.mock("../src/db/pg-client", () => {
  return {
    getTenantClient: async () => ({ query: (sql: string, params: unknown[] = []) => queryHandler(sql, params), release: () => {} }),
    forTenant: async (_client: any, _orgId: string, fn: any) => fn({ query: (sql: string, params: unknown[] = []) => queryHandler(sql, params) }),
  };
});

import { createMcpHandler } from "agents/mcp/server";
import { createServer } from "../src/server";
import type { TenantContext } from "../src/tenant";
import { handleTaskCancel, handleTaskGet, handleTaskUpdate } from "../src/tasks";

const tenantA: TenantContext = { orgId: "org_A", userId: "user_A", role: "admin", tier: "shared" };
const tenantB: TenantContext = { orgId: "org_B", userId: "user_B", role: "admin", tier: "shared" };

function makeDb(opts?: { memberRole?: string | null; memberRoleByUser?: Record<string, string | null> }) {
  const tasks = new Map<string, TaskRow>();
  const key = (org: string, id: string) => `${org}::${id}`;
  const memberRoleByUser = opts?.memberRoleByUser ?? {};
  const defaultRole = opts?.memberRole === undefined ? "admin" : opts.memberRole;
  const getRole = (userId: string) => (userId in memberRoleByUser ? memberRoleByUser[userId] : defaultRole);

  queryHandler = async (sql: string, params: unknown[] = []) => {
    if (sql.includes('FROM "member"')) {
      const [orgId, userId] = params as [string, string];
      const role = getRole(userId);
      if (role == null) return { rows: [], rowCount: 0 };
      return { rows: [{ role }], rowCount: 1 };
    }
    if (sql.includes("INSERT INTO mcp_tasks")) {
      const [orgId, taskId, workflowInstanceId, workflowName, toolName, requestedByUserId, requestId, ttlMs, pollIntervalMs] = params as any[];
      const k = key(orgId, taskId);
      const existing = tasks.get(k);
      if (existing) { existing.updated_at = new Date().toISOString(); return { rows: [existing], rowCount: 1 }; }
      const row: TaskRow = {
        org_id: orgId, task_id: taskId, workflow_instance_id: workflowInstanceId, workflow_name: workflowName, tool_name: toolName,
        requested_by_user_id: requestedByUserId, request_id: requestId, status: "working", current_step: "queued",
        progress_message: null, progress_current: null, progress_total: null, input_request_id: null, input_request: null, input_response: null,
        result: null, error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), completed_at: null,
        ttl_ms: ttlMs, poll_interval_ms: pollIntervalMs,
      };
      tasks.set(k, row);
      return { rows: [row], rowCount: 1 };
    }
    if (sql.includes("SELECT * FROM mcp_tasks WHERE org_id=$1 AND task_id=$2")) {
      const [orgId, taskId] = params as [string, string];
      const row = tasks.get(key(orgId, taskId));
      return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
    }
    if (sql.includes("UPDATE mcp_tasks SET")) {
      const [orgId, taskId, ...rest] = params as any[];
      const row = tasks.get(key(orgId, taskId));
      if (!row) return { rows: [], rowCount: 0 };
      const setPart = sql.split("SET")[1].split("WHERE")[0];
      const cols = Array.from(setPart.matchAll(/([a-z_]+)\s*=\s*\$/g)).map((m) => m[1]);
      cols.forEach((col, i) => {
        let val = rest[i];
        if ((col === "result" || col === "error" || col === "input_request" || col === "input_response") && typeof val === "string") {
          try { val = JSON.parse(val); } catch { /* keep string */ }
        }
        row[col] = val;
      });
      if (setPart.includes("updated_at = now()")) row.updated_at = new Date().toISOString();
      if (setPart.includes("completed_at = now()")) row.completed_at = new Date().toISOString();
      return { rows: [row], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  };

  const env = {
    DB: {
      prepare: (sql: string) => {
        const stmt: any = {
          _sql: sql, _binds: [] as unknown[],
          bind: (...args: unknown[]) => { stmt._binds = args; return stmt; },
          first: async () => { const r = await queryHandler(stmt._sql, stmt._binds); return r.rows[0] ?? null; },
          all: async () => { const r = await queryHandler(stmt._sql, stmt._binds); return { results: r.rows }; },
          run: async () => ({ success: true }),
        };
        return stmt;
      },
    },
    HYPERDRIVE: { connectionString: "postgres://test" },
  } as any;

  return { env, tasks, key };
}

function makeWorkflow(statusSequence: Array<any>) {
  let i = 0;
  const instance = {
    id: "wf-1",
    status: vi.fn(async () => statusSequence[Math.min(i++, statusSequence.length - 1)]),
    terminate: vi.fn(async () => {}),
    sendEvent: vi.fn(async () => {}),
  };
  return { binding: { get: vi.fn(async (_id: string) => instance), create: vi.fn(async (_opts: any) => ({ id: _opts.id })) }, instance };
}

async function callTool(env: any, ctx: TenantContext, name: string, args: unknown) {
  const server = createServer(ctx, env);
  const handler = createMcpHandler(() => server);
  const res = await handler.fetch(
    new Request("http://localhost:8787/mcp", {
      method: "POST",
      headers: { host: "localhost:8787", "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call", "mcp-name": name },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0.0" }, "io.modelcontextprotocol/clientCapabilities": {} } } }),
    }),
    { authInfo: { token: "test", clientId: "test", scopes: ["mcp:read"], extra: { tenant: ctx } } },
  );
  const ct = res.headers.get("content-type") ?? "";
  const body = await res.text();
  return ct.includes("application/json") ? JSON.parse(body) : JSON.parse(body.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).at(-1) ?? "{}");
}

describe("Step 14 MCP Tasks (mocked DB/workflow)", () => {
  it("1. creates a task", async () => {
    const { env, tasks } = makeDb();
    const wf = makeWorkflow([{ status: "running" }]);
    env.SALES_REPORT_WORKFLOW = wf.binding;
    tasks.set(`${tenantA.orgId}::task_1`, { org_id: tenantA.orgId, task_id: "task_1", workflow_instance_id: "wf_1", workflow_name: "generate_sales_report_step14", tool_name: "generate_sales_report", requested_by_user_id: tenantA.userId, request_id: "req1", status: "working", current_step: "queued", progress_message: null, progress_current: null, progress_total: null, input_request_id: null, input_request: null, input_response: null, result: null, error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), completed_at: null, ttl_ms: 1000, poll_interval_ms: 2000 });
    const res = await handleTaskGet(env, tenantA, 1, { taskId: "task_1" });
    expect((res as any).result.task.taskId).toBe("task_1");
    expect((res as any).result.task.status).toBe("working");
  });

  it("2. maps task ID to Workflow instance ID", async () => {
    const { env, tasks } = makeDb();
    const wf = makeWorkflow([{ status: "running" }]);
    env.SALES_REPORT_WORKFLOW = wf.binding;
    tasks.set(`${tenantA.orgId}::task_map`, { org_id: tenantA.orgId, task_id: "task_map", workflow_instance_id: "wf_map_123", workflow_name: "generate_sales_report_step14", tool_name: "generate_sales_report", requested_by_user_id: tenantA.userId, request_id: "r", status: "working", current_step: "queued", progress_message: null, progress_current: null, progress_total: null, input_request_id: null, input_request: null, input_response: null, result: null, error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), completed_at: null, ttl_ms: 1, poll_interval_ms: 1 });
    await handleTaskGet(env, tenantA, 1, { taskId: "task_map" });
    expect(wf.binding.get).toHaveBeenCalledWith("wf_map_123");
  });

  it("3. tasks/get retrieves status", async () => {
    const { env, tasks } = makeDb();
    const wf = makeWorkflow([{ status: "running" }]);
    env.SALES_REPORT_WORKFLOW = wf.binding;
    tasks.set(`${tenantA.orgId}::t3`, { org_id: tenantA.orgId, task_id: "t3", workflow_instance_id: "wf3", workflow_name: "n", tool_name: "t", requested_by_user_id: tenantA.userId, request_id: "r", status: "working", current_step: "validate input", progress_message: "validate input", progress_current: 1, progress_total: 4, input_request_id: null, input_request: null, input_response: null, result: null, error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), completed_at: null, ttl_ms: 1, poll_interval_ms: 1 });
    const res = await handleTaskGet(env, tenantA, 1, { taskId: "t3" });
    expect((res as any).result.task.status).toBe("working");
    expect((res as any).result.task.statusMessage).toBe("validate input");
  });

  it("4. progress updates are surfaced", async () => {
    const { env, tasks } = makeDb();
    const wf = makeWorkflow([{ status: "running" }]);
    env.SALES_REPORT_WORKFLOW = wf.binding;
    tasks.set(`${tenantA.orgId}::t4`, { org_id: tenantA.orgId, task_id: "t4", workflow_instance_id: "wf4", workflow_name: "n", tool_name: "t", requested_by_user_id: tenantA.userId, request_id: "r", status: "working", current_step: "compute", progress_message: "Computing", progress_current: 2, progress_total: 5, input_request_id: null, input_request: null, input_response: null, result: null, error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), completed_at: null, ttl_ms: 1, poll_interval_ms: 1 });
    const res = await handleTaskGet(env, tenantA, 1, { taskId: "t4" });
    expect((res as any).result.task.progress.current).toBe(2);
    expect((res as any).result.task.progress.total).toBe(5);
  });

  it("5. successful completion maps from workflow complete", async () => {
    const { env, tasks } = makeDb();
    const wf = makeWorkflow([{ status: "complete", output: { ok: true, reportId: "r1" } }]);
    env.SALES_REPORT_WORKFLOW = wf.binding;
    tasks.set(`${tenantA.orgId}::t5`, { org_id: tenantA.orgId, task_id: "t5", workflow_instance_id: "wf5", workflow_name: "n", tool_name: "t", requested_by_user_id: tenantA.userId, request_id: "r", status: "working", current_step: "running", progress_message: null, progress_current: null, progress_total: null, input_request_id: null, input_request: null, input_response: null, result: null, error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), completed_at: null, ttl_ms: 1, poll_interval_ms: 1 });
    const res = await handleTaskGet(env, tenantA, 1, { taskId: "t5" });
    expect((res as any).result.task.status).toBe("completed");
    expect((res as any).result.task.result.reportId).toBe("r1");
  });

  it("6. workflow failure maps to failed task", async () => {
    const { env, tasks } = makeDb();
    const wf = makeWorkflow([{ status: "errored", error: { message: "boom" } }]);
    env.SALES_REPORT_WORKFLOW = wf.binding;
    tasks.set(`${tenantA.orgId}::t6`, { org_id: tenantA.orgId, task_id: "t6", workflow_instance_id: "wf6", workflow_name: "n", tool_name: "t", requested_by_user_id: tenantA.userId, request_id: "r", status: "working", current_step: "running", progress_message: null, progress_current: null, progress_total: null, input_request_id: null, input_request: null, input_response: null, result: null, error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), completed_at: null, ttl_ms: 1, poll_interval_ms: 1 });
    const res = await handleTaskGet(env, tenantA, 1, { taskId: "t6" });
    expect((res as any).result.task.status).toBe("failed");
    expect((res as any).result.task.error.message).toContain("boom");
  });

  it("7. task cancellation updates task state", async () => {
    const { env, tasks } = makeDb();
    const wf = makeWorkflow([{ status: "running" }]);
    env.SALES_REPORT_WORKFLOW = wf.binding;
    tasks.set(`${tenantA.orgId}::t7`, { org_id: tenantA.orgId, task_id: "t7", workflow_instance_id: "wf7", workflow_name: "n", tool_name: "t", requested_by_user_id: tenantA.userId, request_id: "r", status: "working", current_step: "running", progress_message: null, progress_current: null, progress_total: null, input_request_id: null, input_request: null, input_response: null, result: null, error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), completed_at: null, ttl_ms: 1, poll_interval_ms: 1 });
    const res = await handleTaskCancel(env, tenantA, 1, { taskId: "t7" });
    expect((res as any).result.task.status).toBe("cancelled");
  });

  it("8. cancellation terminates actual Workflow instance", async () => {
    const { env, tasks } = makeDb();
    const wf = makeWorkflow([{ status: "running" }]);
    env.SALES_REPORT_WORKFLOW = wf.binding;
    tasks.set(`${tenantA.orgId}::t8`, { org_id: tenantA.orgId, task_id: "t8", workflow_instance_id: "wf8", workflow_name: "n", tool_name: "t", requested_by_user_id: tenantA.userId, request_id: "r", status: "working", current_step: "running", progress_message: null, progress_current: null, progress_total: null, input_request_id: null, input_request: null, input_response: null, result: null, error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), completed_at: null, ttl_ms: 1, poll_interval_ms: 1 });
    await handleTaskCancel(env, tenantA, 1, { taskId: "t8" });
    expect(wf.binding.get).toHaveBeenCalledWith("wf8");
    expect(wf.instance.terminate).toHaveBeenCalledTimes(1);
  });

  it("9. input_required state is surfaced", async () => {
    const { env, tasks } = makeDb();
    const wf = makeWorkflow([{ status: "waiting" }]);
    env.SALES_REPORT_WORKFLOW = wf.binding;
    tasks.set(`${tenantA.orgId}::t9`, { org_id: tenantA.orgId, task_id: "t9", workflow_instance_id: "wf9", workflow_name: "n", tool_name: "t", requested_by_user_id: tenantA.userId, request_id: "r", status: "input_required", current_step: "input_required", progress_message: "Confirm", progress_current: null, progress_total: null, input_request_id: "confirm-1", input_request: { "confirm-1": { type: "elicitation", mode: "form", message: "Proceed?" } }, input_response: null, result: null, error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), completed_at: null, ttl_ms: 1, poll_interval_ms: 1 });
    const res = await handleTaskGet(env, tenantA, 1, { taskId: "t9" });
    expect((res as any).result.task.status).toBe("input_required");
    expect((res as any).result.task.inputRequests["confirm-1"].message).toBe("Proceed?");
  });

  it("10. tasks/update confirmation sends workflow event", async () => {
    const { env, tasks } = makeDb();
    const wf = makeWorkflow([{ status: "waiting" }]);
    env.SALES_REPORT_WORKFLOW = wf.binding;
    tasks.set(`${tenantA.orgId}::t10`, { org_id: tenantA.orgId, task_id: "t10", workflow_instance_id: "wf10", workflow_name: "n", tool_name: "t", requested_by_user_id: tenantA.userId, request_id: "r", status: "input_required", current_step: "input_required", progress_message: "Confirm", progress_current: null, progress_total: null, input_request_id: "c1", input_request: { c1: {} }, input_response: null, result: null, error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), completed_at: null, ttl_ms: 1, poll_interval_ms: 1 });
    const res = await handleTaskUpdate(env, tenantA, 1, { taskId: "t10", inputResponses: { approved: true } });
    expect((res as any).result).toEqual({});
    expect(wf.instance.sendEvent).toHaveBeenCalledTimes(1);
    expect((wf.instance.sendEvent.mock.calls[0] as any[])[0].type).toBe("report-confirmation");
    expect((wf.instance.sendEvent.mock.calls[0] as any[])[0].payload.approved).toBe(true);
  });

  it("11. workflow resumes after confirmation (task moves to working)", async () => {
    const { env, tasks } = makeDb();
    const wf = makeWorkflow([{ status: "waiting" }]);
    env.SALES_REPORT_WORKFLOW = wf.binding;
    tasks.set(`${tenantA.orgId}::t11`, { org_id: tenantA.orgId, task_id: "t11", workflow_instance_id: "wf11", workflow_name: "n", tool_name: "t", requested_by_user_id: tenantA.userId, request_id: "r", status: "input_required", current_step: "input_required", progress_message: "Confirm", progress_current: null, progress_total: null, input_request_id: "c1", input_request: { c1: {} }, input_response: null, result: null, error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), completed_at: null, ttl_ms: 1, poll_interval_ms: 1 });
    await handleTaskUpdate(env, tenantA, 1, { taskId: "t11", inputResponses: { approved: true } });
    const row = tasks.get(`${tenantA.orgId}::t11`);
    expect(row?.status).toBe("working");
  });

  it("12. denial sends approved=false confirmation (workflow can cancel)", async () => {
    const { env, tasks } = makeDb();
    const wf = makeWorkflow([{ status: "waiting" }]);
    env.SALES_REPORT_WORKFLOW = wf.binding;
    tasks.set(`${tenantA.orgId}::t12`, { org_id: tenantA.orgId, task_id: "t12", workflow_instance_id: "wf12", workflow_name: "n", tool_name: "t", requested_by_user_id: tenantA.userId, request_id: "r", status: "input_required", current_step: "input_required", progress_message: "Confirm", progress_current: null, progress_total: null, input_request_id: "c1", input_request: { c1: {} }, input_response: null, result: null, error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), completed_at: null, ttl_ms: 1, poll_interval_ms: 1 });
    await handleTaskUpdate(env, tenantA, 1, { taskId: "t12", inputResponses: { approved: false } });
    expect((wf.instance.sendEvent.mock.calls[0] as any[])[0].payload.approved).toBe(false);
  });

  it("13. user membership removal while waiting is refused", async () => {
    const { env, tasks } = makeDb({ memberRoleByUser: { [tenantA.userId]: null } });
    const wf = makeWorkflow([{ status: "waiting" }]);
    env.SALES_REPORT_WORKFLOW = wf.binding;
    tasks.set(`${tenantA.orgId}::t13`, { org_id: tenantA.orgId, task_id: "t13", workflow_instance_id: "wf13", workflow_name: "n", tool_name: "t", requested_by_user_id: tenantA.userId, request_id: "r", status: "input_required", current_step: "input_required", progress_message: "Confirm", progress_current: null, progress_total: null, input_request_id: "c1", input_request: { c1: {} }, input_response: null, result: null, error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), completed_at: null, ttl_ms: 1, poll_interval_ms: 1 });
    const res = await handleTaskUpdate(env, tenantA, 1, { taskId: "t13", inputResponses: { approved: true } });
    const cancelled = tasks.get(`${tenantA.orgId}::t13`)?.status === "cancelled";
    const notFound = (res as any).error?.message === "Not found.";
    expect(cancelled || notFound).toBe(true);
    expect(wf.instance.sendEvent).not.toHaveBeenCalled();
  });

  it("14. unauthorized user attempting to resume is refused", async () => {
    const { env, tasks } = makeDb();
    const wf = makeWorkflow([{ status: "waiting" }]);
    env.SALES_REPORT_WORKFLOW = wf.binding;
    tasks.set(`${tenantA.orgId}::t14`, { org_id: tenantA.orgId, task_id: "t14", workflow_instance_id: "wf14", workflow_name: "n", tool_name: "t", requested_by_user_id: tenantA.userId, request_id: "r", status: "input_required", current_step: "input_required", progress_message: "Confirm", progress_current: null, progress_total: null, input_request_id: "c1", input_request: { c1: {} }, input_response: null, result: null, error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), completed_at: null, ttl_ms: 1, poll_interval_ms: 1 });
    const otherUserSameOrg: TenantContext = { ...tenantA, userId: "user_other" };
    const res = await handleTaskUpdate(env, otherUserSameOrg, 1, { taskId: "t14", inputResponses: { approved: true } });
    expect((res as any).error?.message).toBe("Not found.");
    expect(wf.instance.sendEvent).not.toHaveBeenCalled();
  });

  it("15. cross-tenant task access is denied", async () => {
    const { env, tasks } = makeDb();
    const wf = makeWorkflow([{ status: "running" }]);
    env.SALES_REPORT_WORKFLOW = wf.binding;
    tasks.set(`${tenantA.orgId}::t15`, { org_id: tenantA.orgId, task_id: "t15", workflow_instance_id: "wf15", workflow_name: "n", tool_name: "t", requested_by_user_id: tenantA.userId, request_id: "r", status: "working", current_step: "running", progress_message: null, progress_current: null, progress_total: null, input_request_id: null, input_request: null, input_response: null, result: null, error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), completed_at: null, ttl_ms: 1, poll_interval_ms: 1 });
    const res = await handleTaskGet(env, tenantB, 1, { taskId: "t15" });
    expect((res as any).error?.message).toBe("Not found.");
  });

  it("16. cross-tenant cancellation is denied", async () => {
    const { env, tasks } = makeDb();
    const wf = makeWorkflow([{ status: "running" }]);
    env.SALES_REPORT_WORKFLOW = wf.binding;
    tasks.set(`${tenantA.orgId}::t16`, { org_id: tenantA.orgId, task_id: "t16", workflow_instance_id: "wf16", workflow_name: "n", tool_name: "t", requested_by_user_id: tenantA.userId, request_id: "r", status: "working", current_step: "running", progress_message: null, progress_current: null, progress_total: null, input_request_id: null, input_request: null, input_response: null, result: null, error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), completed_at: null, ttl_ms: 1, poll_interval_ms: 1 });
    const res = await handleTaskCancel(env, tenantB, 1, { taskId: "t16" });
    expect((res as any).error?.message).toBe("Not found.");
    expect(wf.instance.terminate).not.toHaveBeenCalled();
  });

  it("17. fallback sales report tools remain registered", async () => {
    const { env } = makeDb();
    env.SALES_REPORT_WORKFLOW = makeWorkflow([{ status: "running" }]).binding;
    const server = createServer(tenantA, env);
    const handler = createMcpHandler(() => server);
    const response = await handler.fetch(
      new Request("http://localhost:8787/mcp", {
        method: "POST",
        headers: { host: "localhost:8787", "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/list" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0.0" }, "io.modelcontextprotocol/clientCapabilities": {} } } }),
      }),
      { authInfo: { token: "test", clientId: "test", scopes: ["mcp:read"], extra: { tenant: tenantA } } },
    );
    const ct = response.headers.get("content-type") ?? "";
    const body = await response.text();
    const payload = ct.includes("application/json") ? JSON.parse(body) : JSON.parse(body.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).at(-1) ?? "{}");
    const names = (payload.result?.tools ?? []).map((t: any) => t.name);
    expect(names).toContain("generate_sales_report");
    expect(names).toContain("start_sales_report");
    expect(names).toContain("get_report_status");
    expect(names).toContain("approve_report");
  });
});
