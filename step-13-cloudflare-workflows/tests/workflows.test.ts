import { describe, expect, it, vi } from "vitest";
import { createMcpHandler } from "agents/mcp/server";
import type { WorkflowStep } from "cloudflare:workers";
import { createServer } from "../src/server";
import type { TenantContext } from "../src/tenant";
import type { DbEnv, Queryable } from "../src/db/pg-client";
import {
  APPROVAL_EVENT_TYPE,
  WORKFLOW_NAME,
  SalesReportWorkflow,
  computeSalesSummary,
  readOrdersPage,
  roleMayApprove,
  type OrderLine,
  type SalesReportParams,
} from "../src/workflows";

const tenantA: TenantContext = { orgId: "org_A", userId: "user_A", role: "admin", tier: "shared" };
const tenantB: TenantContext = { orgId: "org_B", userId: "user_B", role: "admin", tier: "shared" };

function orderLine(partial: Partial<OrderLine> = {}): OrderLine {
  return {
    org_id: "org_A",
    order_id: "o1",
    order_date: "2026-01-15",
    customer_id: "cus_1",
    customer_name: "Customer One",
    product_id: "prd_1",
    product_name: "Scanner",
    category_id: "cat_hw",
    quantity: 2,
    unit_price: 100,
    line_revenue: 200,
    ...partial,
  };
}

function fakeD1(roles: Map<string, string | null>): D1Database {
  return {
    prepare: (_sql: string) => {
      const stmt = {
        _args: [] as unknown[],
        bind: (...args: unknown[]) => { stmt._args = args; return stmt; },
        first: async () => {
          const [orgId, userId] = stmt._args as [string, string];
          const role = roles.get(`${orgId}:${userId}`);
          return role === undefined || role === null ? null : { role };
        },
      };
      return stmt;
    },
  } as unknown as D1Database;
}

function fakeDb(roles: Map<string, string | null>, reports: Map<string, Record<string, unknown>> = new Map()): Queryable {
  return {
    async query(text: string, params: unknown[] = []) {
      const sql = text.toLowerCase().replace(/\s+/g, " ").trim();
      if (sql === "begin" || sql === "commit" || sql === "rollback" || sql.startsWith("select set_config")) return { rows: [] };

      // readOrdersPage
      if (sql.includes("from orders o") && sql.includes("order_items")) {
        return { rows: [
          { org_id: "org_A", order_id: "o1", order_date: "2026-01-15", customer_id: "cus_1", customer_name: "Customer One", product_id: "prd_1", product_name: "Scanner", category_id: "cat_hw", quantity: 1, unit_price: "100" },
        ] };
      }

      if (sql.includes("insert into reports")) {
        const [orgId, reportId, runId, requestedByUserId, requestId, idempotencyKey, workflowName, year] = params as unknown[];
        const key = `${orgId}::${reportId}`;
        if (reports.has(key)) return { rows: [], rowCount: 0 };
        reports.set(key, {
          org_id: orgId, report_id: reportId, run_id: runId, requested_by_user_id: requestedByUserId, request_id: requestId,
          idempotency_key: idempotencyKey ?? null, workflow_name: workflowName, year, status: "queued", current_step: "queued",
          published: false, published_at: null, refusal_reason: null, error: null, totals: null, summary: null, report: null,
          approved_by_user_id: null, approved_at: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        });
        return { rows: [{ run_id: runId }], rowCount: 1 };
      }

      if (sql.includes("from reports") && sql.includes("where org_id = $1 and run_id = $2")) {
        const [orgId, runId] = params as [string, string];
        const row = [...reports.values()].find((r) => r.org_id === orgId && r.run_id === runId);
        return row ? { rows: [row] } : { rows: [] };
      }

      if (sql.includes("select status, published from reports")) {
        const [orgId, reportId] = params as [string, string];
        const row = reports.get(`${orgId}::${reportId}`);
        return row ? { rows: [{ status: row.status, published: row.published }] } : { rows: [] };
      }

      if (sql.includes("update reports set status = 'awaiting_approval'")) {
        const [orgId, reportId, currentStep, summary, report] = params as unknown[];
        const row = reports.get(`${orgId}::${reportId}`);
        if (row) Object.assign(row, { status: "awaiting_approval", current_step: currentStep, summary: JSON.parse(String(summary)), report: JSON.parse(String(report)) });
        return { rows: [] };
      }
      if (sql.includes("update reports set status = 'published'")) {
        const [orgId, reportId, approvedBy] = params as [string, string, string];
        const row = reports.get(`${orgId}::${reportId}`);
        if (row) Object.assign(row, { status: "published", current_step: "published", published: true, approved_by_user_id: approvedBy });
        return { rows: [] };
      }
      if (sql.includes("update reports set status = 'refused'")) {
        const [orgId, reportId, reason] = params as [string, string, string];
        const row = reports.get(`${orgId}::${reportId}`);
        if (row) Object.assign(row, { status: "refused", current_step: "refused", published: false, refusal_reason: reason });
        return { rows: [] };
      }
      if (sql.includes("update reports set status = 'failed'") || sql.includes("update reports set status = 'failed', current_step = 'failed'")) {
        const [orgId, reportId, error] = params as [string, string, string];
        const row = reports.get(`${orgId}::${reportId}`);
        if (row) Object.assign(row, { status: "failed", current_step: "failed", error });
        return { rows: [] };
      }
      if (sql.includes("update reports set current_step")) return { rows: [] };
      if (sql.includes("update reports set status = 'failed'")) return { rows: [] };

      return { rows: [] };
    },
  };
}

class FakeWorkflowStep {
  cache = new Map<string, unknown>();
  calls: string[] = [];
  executed: string[] = [];
  sleepCalls: Array<{ name: string; duration: unknown }> = [];
  waiting: Array<{ name: string; options: unknown }> = [];
  onWait?: () => void;

  async do<T>(name: string, configOrCallback: unknown, maybeCallback?: unknown): Promise<T> {
    this.calls.push(name);
    if (this.cache.has(name)) return this.cache.get(name) as T;
    const callback = (typeof configOrCallback === "function" ? configOrCallback : maybeCallback) as () => Promise<T>;
    this.executed.push(name);
    const retries = typeof configOrCallback === "object" && configOrCallback !== null && "retries" in configOrCallback
      ? ((configOrCallback as { retries?: { limit?: number } }).retries?.limit ?? 0)
      : 0;
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const result = await callback();
        this.cache.set(name, result);
        return result;
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  }
  async sleep(name: string, duration: unknown): Promise<void> { this.sleepCalls.push({ name, duration }); }
  async sleepUntil(_name: string, _timestamp: Date | number): Promise<void> { /* no-op */ }
  async waitForEvent<T>(name: string, options: { type: string; timeout?: unknown }): Promise<{ type: string; payload: T; timestamp: Date }> {
    this.waiting.push({ name, options });
    this.onWait?.();
    return { type: APPROVAL_EVENT_TYPE, payload: {
      orgId: "org_A", userId: "approver", requestId: "approval-req", approvedAt: new Date().toISOString(),
    } as T, timestamp: new Date() };
  }
}

function seedReport(reports: Map<string, Record<string, unknown>>, orgId = "org_A", reportId = "sr_test"): void {
  reports.set(`${orgId}::${reportId}`, {
    org_id: orgId, report_id: reportId, run_id: reportId, requested_by_user_id: "user_A", request_id: "req_1",
    idempotency_key: null, workflow_name: WORKFLOW_NAME, year: 2026, status: "queued", current_step: "queued",
    published: false, published_at: null, refusal_reason: null, error: null, totals: null, summary: null, report: null,
    approved_by_user_id: null, approved_at: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  });
}

function payload(partial: Partial<SalesReportParams> = {}): SalesReportParams {
  return {
    orgId: "org_A", userId: "user_A", requestedByUserId: "user_A", requestId: "req_1", requestedAt: new Date().toISOString(),
    tenantTier: "shared", year: 2026, runId: "sr_test", reportId: "sr_test", workflowName: WORKFLOW_NAME,
    approvalTimeout: "7 days", pageSize: 500, ...partial,
  };
}

function makeWorkflow(env: DbEnv): SalesReportWorkflow {
  const workflow = Object.create(SalesReportWorkflow.prototype) as SalesReportWorkflow;
  (workflow as unknown as { env: DbEnv }).env = env;
  return workflow;
}

async function callTool(env: DbEnv, ctx: TenantContext, name: string, args: unknown) {
  const server = createServer(ctx, env);
  const handler = createMcpHandler(() => server);
  const res = await handler.fetch(new Request("http://localhost:8787/mcp", {
    method: "POST",
    headers: { host: "localhost:8787", "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call", "Mcp-Name": name },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientInfo": { name: "tests", version: "1" }, "io.modelcontextprotocol/clientCapabilities": {} } } }),
  }));
  const body = await res.text();
  const ct = res.headers.get("content-type") ?? "";
  if (ct.includes("application/json")) return JSON.parse(body) as Record<string, unknown>;
  const line = body.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).at(-1);
  return JSON.parse(line ?? "{}") as Record<string, unknown>;
}

describe("Step 13 sales summary + paging", () => {
  it("computes totals by month, product, and customer", () => {
    const summary = computeSalesSummary(2026, [
      orderLine({ order_id: "o1", order_date: "2026-01-05", line_revenue: 200, quantity: 2 }),
      orderLine({ order_id: "o1", order_date: "2026-01-05", product_id: "prd_2", product_name: "Labels", line_revenue: 50, quantity: 5 }),
      orderLine({ order_id: "o2", order_date: "2026-02-01", customer_id: "cus_2", customer_name: "Two", line_revenue: 100, quantity: 1 }),
    ]);
    expect(summary.orderCount).toBe(2);
    expect(summary.orderLineCount).toBe(3);
    expect(summary.totalRevenue).toBe(350);
    expect(summary.totalUnits).toBe(8);
    expect(summary.byMonth.find((m) => m.key === "2026-01")?.revenue).toBe(250);
    expect(summary.byProduct.find((p) => p.key === "prd_1")?.revenue).toBe(300);
    expect(summary.byCustomer.find((c) => c.key === "cus_2")?.revenue).toBe(100);
    expect(Object.keys(summary.byProduct[0] ?? {})).not.toContain("__orders");
  });

  it("reads stable pages and applies tenant + year scope", async () => {
    const calls: Array<{ sql: string; params: unknown[] }> = [];
    const db: Queryable = { async query(sql, params = []) { calls.push({ sql, params }); return { rows: [] }; } };
    await readOrdersPage(db, "org_A", 2026, 2, 500);
    expect(calls[0].params).toEqual(["org_A", "2026-01-01", "2027-01-01", 501, 500]);
    expect(calls[0].sql).toMatch(/ORDER BY o\.order_date ASC, o\.order_id ASC, oi\.product_id ASC/);
    expect(calls[0].sql).toMatch(/o\.org_id = \$1/);
  });

  it("only admins/owners can approve", () => {
    expect(roleMayApprove("admin")).toBe(true);
    expect(roleMayApprove("owner")).toBe(true);
    expect(roleMayApprove("member")).toBe(false);
    expect(roleMayApprove(null)).toBe(false);
  });
});

describe("Step 13 generate_sales_report Workflow", () => {
  it("runs durable steps, waits for approval, re-checks authority, publishes", async () => {
    const roles = new Map([["org_A:user_A", "admin"], ["org_A:approver", "admin"]]);
    const reports = new Map<string, Record<string, unknown>>(); seedReport(reports);
    const env = { __testDb: fakeDb(roles, reports), DB: fakeD1(roles) } as DbEnv;
    const workflow = makeWorkflow(env);
    const step = new FakeWorkflowStep();

    const result = await workflow.run({ payload: payload(), timestamp: new Date(), instanceId: "sr_test", workflowName: WORKFLOW_NAME }, step as unknown as WorkflowStep);

    expect(result.published).toBe(true);
    expect(step.calls).toContain("read orders page 1");
    expect(step.calls).toContain("compute totals by month product customer");
    expect(step.calls).toContain("save draft report");
    expect(step.waiting[0]?.name).toBe("wait for manager approval");
    expect(step.sleepCalls).toEqual([{ name: "settle before approval", duration: "10 seconds" }]);
    expect(step.waiting[0]?.options).toMatchObject({ type: APPROVAL_EVENT_TYPE, timeout: "7 days" });
    expect(step.calls).toContain("recheck publish authority");
    expect(step.calls).toContain("publish report");
  });

  it("step persistence/recovery does not rerun completed steps", async () => {
    const roles = new Map([["org_A:user_A", "admin"], ["org_A:approver", "admin"]]);
    const reports = new Map<string, Record<string, unknown>>(); seedReport(reports);
    const env = { __testDb: fakeDb(roles, reports), DB: fakeD1(roles) } as DbEnv;
    const workflow = makeWorkflow(env);
    const step = new FakeWorkflowStep();
    let failApprovalOnce = true;
    const originalWait = step.waitForEvent.bind(step);
    step.waitForEvent = async <T,>(name: string, options: { type: string; timeout?: unknown }) => {
      if (failApprovalOnce) { failApprovalOnce = false; throw new Error("simulated interruption before approval"); }
      return originalWait<T>(name, options);
    };

    await expect(workflow.run({ payload: payload(), timestamp: new Date(), instanceId: "sr_test", workflowName: WORKFLOW_NAME }, step as unknown as WorkflowStep)).rejects.toThrow(/interruption/);
    const callsAfterInterruption = step.executed.filter((c) => c === "read orders page 1").length;
    const result = await workflow.run({ payload: payload(), timestamp: new Date(), instanceId: "sr_test", workflowName: WORKFLOW_NAME }, step as unknown as WorkflowStep);
    expect(result.published).toBe(true);
    expect(step.executed.filter((c) => c === "read orders page 1").length).toBe(callsAfterInterruption); // cached, not rerun
    expect(step.cache.has("read orders page 1")).toBe(true);
  });

  it("retries a transient step error then succeeds", async () => {
    const roles = new Map([["org_A:user_A", "admin"], ["org_A:approver", "admin"]]);
    const retryReports = new Map<string, Record<string, unknown>>(); seedReport(retryReports);
    const base = fakeDb(roles, retryReports);
    let transientReads = 0;
    const retryDb: Queryable = { async query(text, params = []) {
      if (text.toLowerCase().includes("from orders o") && transientReads++ === 0) throw new Error("connection timeout");
      return base.query(text, params);
    } };
    const env = { __testDb: retryDb, DB: fakeD1(roles) } as DbEnv;
    const workflow = makeWorkflow(env);
    const step = new FakeWorkflowStep();
    const result = await workflow.run({ payload: payload(), timestamp: new Date(), instanceId: "sr_test", workflowName: WORKFLOW_NAME }, step as unknown as WorkflowStep);
    expect(result.published).toBe(true);
    expect(transientReads).toBeGreaterThanOrEqual(2);
  });

  it("refuses when starter is removed before publish", async () => {
    const roles = new Map([["org_A:user_A", "admin"], ["org_A:approver", "admin"]]);
    const env = { __testDb: fakeDb(roles, new Map()), DB: fakeD1(roles) } as DbEnv;
    const workflow = makeWorkflow(env);
    const step = new FakeWorkflowStep();
    step.onWait = () => { roles.delete("org_A:user_A"); };
    const result = await workflow.run({ payload: payload(), timestamp: new Date(), instanceId: "sr_test", workflowName: WORKFLOW_NAME }, step as unknown as WorkflowStep);
    expect(result.published).toBe(false);
    expect(result.refused).toBe(true);
  });

  it("refuses when approver is demoted before publish", async () => {
    const roles = new Map([["org_A:user_A", "admin"], ["org_A:approver", "admin"]]);
    const env = { __testDb: fakeDb(roles, new Map()), DB: fakeD1(roles) } as DbEnv;
    const workflow = makeWorkflow(env);
    const step = new FakeWorkflowStep();
    step.onWait = () => { roles.set("org_A:approver", "member"); };
    const result = await workflow.run({ payload: payload(), timestamp: new Date(), instanceId: "sr_test", workflowName: WORKFLOW_NAME }, step as unknown as WorkflowStep);
    expect(result.published).toBe(false);
    expect(result.refused).toBe(true);
  });

  it("invalid workflow payload is non-retryable", async () => {
    const env = { __testDb: fakeDb(new Map(), new Map()), DB: fakeD1(new Map()) } as DbEnv;
    const workflow = makeWorkflow(env);
    await expect(workflow.run({ payload: payload({ year: 1800 }), timestamp: new Date(), instanceId: "x", workflowName: WORKFLOW_NAME }, new FakeWorkflowStep() as unknown as WorkflowStep)).rejects.toThrow();
  });
});

describe("Step 13 MCP integration + tenant isolation", () => {
  it("registers start_sales_report, get_report_status, approve_report with annotations", async () => {
    const server = createServer(tenantA, { DEV_NEON_URL: "postgres://placeholder" });
    const handler = createMcpHandler(() => server);
    const res = await handler.fetch(new Request("http://localhost:8787/mcp", {
      method: "POST", headers: { host: "localhost:8787", "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/list" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientInfo": { name: "tests", version: "1" }, "io.modelcontextprotocol/clientCapabilities": {} } } }),
    }));
    const body = await res.text();
    const payloadJson = JSON.parse(body.includes("data:") ? body.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).at(-1) ?? "{}" : body) as { result?: { tools?: Array<{ name: string; annotations?: Record<string, boolean> }> } };
    const tools = payloadJson.result?.tools ?? [];
    const start = tools.find((t) => t.name === "start_sales_report");
    const status = tools.find((t) => t.name === "get_report_status");
    const approve = tools.find((t) => t.name === "approve_report");
    expect(start?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false, idempotentHint: true });
    expect(status?.annotations).toMatchObject({ readOnlyHint: true, idempotentHint: true });
    expect(approve?.annotations).toMatchObject({ readOnlyHint: false, idempotentHint: true });
  });

  it("start_sales_report validates input and does not start on invalid request", async () => {
    const roles = new Map([["org_A:user_A", "admin"]]);
    const create = vi.fn(async () => ({ id: "x" }));
    const env = { DEV_NEON_URL: "postgres://placeholder", DB: fakeD1(roles), __testDb: fakeDb(roles, new Map()), SALES_REPORT_WORKFLOW: { create, get: async () => ({}) } } as unknown as DbEnv;
    const res = await callTool(env, tenantA, "start_sales_report", { year: 1800 });
    expect(JSON.stringify(res)).toMatch(/error|invalid|1900/i);
    expect(create).not.toHaveBeenCalled();
  });

  it("duplicate starts with same idempotency key create one workflow", async () => {
    const roles = new Map([["org_A:user_A", "admin"]]);
    const reports = new Map<string, Record<string, unknown>>();
    const create = vi.fn(async () => ({ id: "x" }));
    const env = { DEV_NEON_URL: "postgres://placeholder", DB: fakeD1(roles), __testDb: fakeDb(roles, reports), SALES_REPORT_WORKFLOW: { create, get: async () => ({ status: async () => ({ status: "queued" }) }) } } as unknown as DbEnv;
    const first = await callTool(env, tenantA, "start_sales_report", { year: 2026, idempotencyKey: "same" });
    const second = await callTool(env, tenantA, "start_sales_report", { year: 2026, idempotencyKey: "same" });
    expect(JSON.stringify(first)).not.toMatch(/Could not start/);
    expect(JSON.stringify(second)).not.toMatch(/Could not start/);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("get_report_status cannot read another tenant's run", async () => {
    const rolesA = new Map([["org_A:user_A", "admin"], ["org_B:user_B", "admin"]]);
    const reports = new Map<string, Record<string, unknown>>();
    reports.set("org_A::sr_x", { org_id: "org_A", report_id: "sr_x", run_id: "sr_x", requested_by_user_id: "user_A", workflow_name: WORKFLOW_NAME, year: 2026, status: "awaiting_approval", current_step: "wait for manager approval", published: false, published_at: null, refusal_reason: null, error: null, totals: null, summary: null, report: null, approved_by_user_id: null, approved_at: null, created_at: "", updated_at: "" });
    const env = { DEV_NEON_URL: "postgres://placeholder", DB: fakeD1(rolesA), __testDb: fakeDb(rolesA, reports), SALES_REPORT_WORKFLOW: { get: async () => ({ status: async () => ({ status: "waiting" }) }) } } as unknown as DbEnv;
    const other = await callTool(env, tenantB, "get_report_status", { runId: "sr_x" });
    expect(JSON.stringify(other)).toMatch(/Not found/i);
  });

  it("approve_report requires current admin/owner and sends event only for own tenant run", async () => {
    const roles = new Map([["org_A:user_A", "admin"], ["org_A:approver", "admin"]]);
    const reports = new Map<string, Record<string, unknown>>();
    reports.set("org_A::sr_x", { org_id: "org_A", report_id: "sr_x", run_id: "sr_x", requested_by_user_id: "user_A", workflow_name: WORKFLOW_NAME, year: 2026, status: "awaiting_approval", current_step: "wait for manager approval", published: false, published_at: null, refusal_reason: null, error: null, totals: null, summary: null, report: null, approved_by_user_id: null, approved_at: null, created_at: "", updated_at: "" });
    const sendEvent = vi.fn(async (_event: unknown) => {});
    const env = { DEV_NEON_URL: "postgres://placeholder", DB: fakeD1(roles), __testDb: fakeDb(roles, reports), SALES_REPORT_WORKFLOW: { get: async () => ({ sendEvent }) } } as unknown as DbEnv;

    const approverTenant: TenantContext = { orgId: "org_A", userId: "approver", role: "admin", tier: "shared" };
    const okRes = await callTool(env, approverTenant, "approve_report", { runId: "sr_x" });
    expect(JSON.stringify(okRes)).not.toMatch(/Could not approve/);
    expect(sendEvent).toHaveBeenCalledTimes(1);
    expect(sendEvent.mock.calls[0]?.[0]).toMatchObject({ type: APPROVAL_EVENT_TYPE, payload: { orgId: "org_A", userId: "approver" } });

    // DB says approver is not admin/owner, even if ctx.role says admin.
    roles.set("org_A:approver", "member");
    await callTool(env, approverTenant, "approve_report", { runId: "sr_x" });
    expect(sendEvent).toHaveBeenCalledTimes(1);
  });
});
