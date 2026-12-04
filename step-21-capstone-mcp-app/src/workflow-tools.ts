import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { untrustedDataBlock, sealRequestState, verifyRequestState } from "./security";
import { forTenant, getTenantClient, type DbEnv } from "./db/pg-client";
import { checkWriteLimit, rateLimitError } from "./draft-tools";
import type { TenantContext } from "./tenant";
import { tenantEnvelope } from "./tenant";
import {
  APPROVAL_EVENT_TYPE,
  APPROVAL_TIMEOUT,
  SALES_REPORT_PAGE_SIZE,
  WORKFLOW_NAME,
  approvalEventSchema,
  getMemberRole,
  roleMayApprove,
  roleMayStartReport,
  type SalesReportParams,
} from "./workflows";
import { createTaskRecord, TASK_POLL_INTERVAL_MS, TASK_TTL_MS, toMcpTask, getTaskForTenant, syncTaskFromWorkflow, handleTaskGet, handleTaskCancel, handleTaskUpdate } from "./tasks";
import { WIDGET_URIS } from "./widgets";

type ToolResponse = {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

type WorkflowEnv = DbEnv & { SALES_REPORT_WORKFLOW?: Workflow<SalesReportParams> };

const NOT_FOUND = "Not found.";

function ok(summary: string, data: Record<string, unknown>, meta?: Record<string, unknown>): ToolResponse {
  const payload = data.result !== undefined ? data.result : data;
  const text = `${summary}\n${untrustedDataBlock("result", payload)}`;
  return { content: [{ type: "text", text }], structuredContent: data, ...(meta ? { _meta: meta } : {}) };
}
function fail(message: string): ToolResponse { return { content: [{ type: "text", text: message }], isError: true }; }

async function withTenant<T>(env: DbEnv, ctx: TenantContext, fn: (tx: import("./db/pg-client").Queryable) => Promise<T>): Promise<T> {
  const client = await getTenantClient(env, ctx.tier);
  return forTenant(client, ctx.orgId, fn);
}

async function checkCurrentMember(env: DbEnv, ctx: TenantContext, admin = false): Promise<boolean> {
  const { getAuthDb } = await import('./auth'); const role = await getMemberRole(getAuthDb(env as any) as any, ctx.orgId, ctx.userId);
  return admin ? roleMayApprove(role) : roleMayStartReport(role);
}

function safeError(error: unknown): string {
  if (error instanceof Error) return error.message.slice(0, 300);
  return "Workflow operation failed.";
}

async function computeRunId(parts: { orgId: string; userId: string; year: number; requestId: string; idempotencyKey?: string }): Promise<string> {
  const material = `${parts.orgId}\n${parts.userId}\n${parts.year}\n${parts.idempotencyKey ?? parts.requestId}`;
  const data = new TextEncoder().encode(material);
  const digest = await crypto.subtle.digest("SHA-256", data);
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `sr_${hex}`; // 67 chars, valid Workflow instance id, no tenant data exposed in id
}

interface ReportRow {
  org_id: string;
  report_id: string;
  run_id: string;
  requested_by_user_id: string;
  workflow_name: string;
  year: number | string;
  status: string;
  current_step: string;
  published: boolean;
  published_at: string | null;
  refusal_reason: string | null;
  error: string | null;
  totals: unknown;
  summary: unknown;
  report: unknown;
  approved_by_user_id: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

async function getReportForTenant(env: DbEnv, ctx: TenantContext, runId: string): Promise<ReportRow | null> {
  return withTenant(env, ctx, async (tx) => {
    const result = await tx.query(
      `SELECT org_id, report_id, run_id, requested_by_user_id, workflow_name, year, status, current_step,
              published, published_at, refusal_reason, error, totals, summary, report, approved_by_user_id, approved_at, created_at, updated_at
       FROM reports WHERE org_id = $1 AND run_id = $2 LIMIT 1`,
      [ctx.orgId, runId],
    );
    return (result.rows[0] as unknown as ReportRow | undefined) ?? null;
  });
}

async function getWorkflowStatus(env: WorkflowEnv, runId: string): Promise<{ status: string; error?: { name?: string; message?: string }; output?: unknown }> {
  if (!env.SALES_REPORT_WORKFLOW) return { status: "unknown" };
  try {
    const instance = await env.SALES_REPORT_WORKFLOW.get(runId);
    const status = await instance.status();
    return { status: status.status, error: status.error, output: status.output };
  } catch {
    return { status: "unknown" };
  }
}

const workflowRunId = z.string().min(1).max(100).describe("Run ID returned by start_sales_report.");

export function registerWorkflowTools(server: McpServer, ctx: TenantContext, env: WorkflowEnv): void {
  server.registerTool(
    "generate_sales_report",
    {
      title: "Generate sales report (Task)",
      description:
        "Start a durable Cloudflare Workflow sales report as an MCP Task. Returns a task handle immediately; use tasks/get to poll status, tasks/update to answer input_required confirmations, and tasks/cancel to terminate. The task handle maps to a Workflow instance ID and is scoped to the caller's company. For clients without Tasks support, use start_sales_report and get_report_status.",
      inputSchema: {
        year: z.number().int().min(1900).max(9999).optional().describe("Calendar year to report. Defaults to the current UTC year."),
        idempotencyKey: z.string().min(1).max(100).optional().describe("Optional stable key to make duplicate starts return the same task."),
        confirmationToken: z.string().max(4000).optional().describe("Sealed confirmation token returned by a prior input_required response. Required before starting expensive report generation."),
      },
      outputSchema: {
        result: z.object({
          task: z.unknown(),
          taskId: z.string(),
          runId: z.string(),
          workflowName: z.string(),
          status: z.string(),
          year: z.number(),
          orgScoped: z.boolean(),
        }),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ year, idempotencyKey, confirmationToken }) => {
      const limit = await checkWriteLimit(env, ctx);
      if (!limit.allowed) return rateLimitError(limit);
      if (!env.SALES_REPORT_WORKFLOW) return fail("The sales report Workflow binding is not configured.");
      const { getAuthDb } = await import('./auth'); const authDb = getAuthDb(env as any);
      const memberRole = await getMemberRole(authDb as any, ctx.orgId, ctx.userId);
      if (!roleMayStartReport(memberRole)) return fail(NOT_FOUND);
      const reportYear = year ?? new Date().getUTCFullYear();

      // Cost/usage confirmation before expensive report generation (form-mode fallback).
      const secret = (env as any).BILLING_REQUEST_STATE_SECRET || (env as any).BETTER_AUTH_SECRET;
      const actionArgs = { year: reportYear, idempotencyKey: idempotencyKey ?? null };
      if (!confirmationToken) {
        if (!secret) return fail("Confirmation secret is not configured.");
        const token = await sealRequestState(secret, { orgId: ctx.orgId, userId: ctx.userId, tool: "generate_sales_report", action: "confirm_generate_sales_report", args: actionArgs, ttlMs: 10 * 60 * 1000 });
        return ok("Confirmation required before generating sales report.", { kind: "input_required", mode: "form", status: "input_required", tool: "generate_sales_report", message: `Generating sales report for ${reportYear} is an expensive action (workflow + DB reads + task). Estimated usage cost: 1 tool call plus workflow/report runtime resources. Confirm to proceed.`, estimatedUsageCost: 1, confirmationToken: token, result: { status: "input_required", confirmationToken: token, year: reportYear } });
      }
      if (!secret) return fail("Confirmation secret is not configured.");
      const verified = await verifyRequestState(secret, confirmationToken, { orgId: ctx.orgId, userId: ctx.userId, tool: "generate_sales_report", action: "confirm_generate_sales_report", args: actionArgs });
      if (!verified.ok) return fail(`Report confirmation invalid or expired (${verified.reason}). Please retry to get a new confirmation token.`);
      const requestId = crypto.randomUUID();
      const runId = await computeRunId({ orgId: ctx.orgId, userId: ctx.userId, year: reportYear, requestId, idempotencyKey });
      const reportId = runId;
      const envelope = tenantEnvelope(ctx, requestId);
      const params: SalesReportParams = {
        orgId: envelope.orgId, userId: envelope.userId, requestedByUserId: ctx.userId, requestId: envelope.requestId,
        requestedAt: new Date().toISOString(), tenantTier: ctx.tier, year: reportYear, runId, reportId,
        workflowName: WORKFLOW_NAME, approvalTimeout: APPROVAL_TIMEOUT, pageSize: SALES_REPORT_PAGE_SIZE,
      };
      try {
        const existing = await getTaskForTenant(env, ctx, runId);
        if (existing) {
          const synced = await syncTaskFromWorkflow(env as any, ctx, existing);
          return ok(`Task ${runId} already exists.`, { result: { task: toMcpTask(synced), taskId: runId, runId, workflowName: WORKFLOW_NAME, status: synced.status, year: reportYear, orgScoped: true } });
        }
        const inserted = await withTenant(env, ctx, async (tx) => {
          const r = await tx.query(
            `INSERT INTO reports (org_id, report_id, run_id, requested_by_user_id, request_id, idempotency_key, workflow_name, year, status, current_step)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'queued','queued') ON CONFLICT (org_id, report_id) DO NOTHING RETURNING run_id`,
            [ctx.orgId, reportId, runId, ctx.userId, requestId, idempotencyKey ?? null, WORKFLOW_NAME, reportYear],
          );
          return r.rows.length > 0;
        });
        if (!inserted) {
          const existingReport = await getReportForTenant(env, ctx, runId);
          if (existingReport) {
            const task = await createTaskRecord(env, ctx, { taskId: runId, workflowInstanceId: runId, workflowName: WORKFLOW_NAME, toolName: "generate_sales_report", requestId });
            return ok(`Task ${runId} already exists.`, { result: { task: toMcpTask(task), taskId: runId, runId, workflowName: WORKFLOW_NAME, status: existingReport.status === "published" ? "completed" : "working", year: reportYear, orgScoped: true } });
          }
        }
        await createTaskRecord(env, ctx, { taskId: runId, workflowInstanceId: runId, workflowName: WORKFLOW_NAME, toolName: "generate_sales_report", requestId });
        try {
          await env.SALES_REPORT_WORKFLOW.create({ id: runId, params });
        } catch (error) {
          const message = safeError(error);
          if (!message.includes("already_exists")) {
            await withTenant(env, ctx, async (tx) => {
              await tx.query(`UPDATE reports SET status='failed', current_step='failed', error=$3, updated_at=now() WHERE org_id=$1 AND report_id=$2`, [ctx.orgId, reportId, message.slice(0,1000)]);
              await tx.query(`UPDATE mcp_tasks SET status='failed', current_step='failed', error=$3::jsonb, completed_at=now(), updated_at=now() WHERE org_id=$1 AND task_id=$2`, [ctx.orgId, runId, JSON.stringify({ message: message.slice(0,500) })]);
            });
            return fail(`Could not start workflow: ${message}`);
          }
        }
        const task = await getTaskForTenant(env, ctx, runId);
        return ok(`Task ${runId} started. Poll tasks/get for progress.`, { result: { task: task ? toMcpTask(task) : { taskId: runId, status: "working" }, taskId: runId, runId, workflowName: WORKFLOW_NAME, status: "working", year: reportYear, orgScoped: true } }, { ui: { resourceUri: WIDGET_URIS.taskStatus } });
      } catch (error) {
        return fail(`Could not start task: ${safeError(error)}`);
      }
    },
  );

  server.registerTool(
    "start_sales_report",
    {
      title: "Start a year-end sales report",
      description:
        "Start a durable Cloudflare Workflow named generate_sales_report for the signed-in user's company. Returns a run ID immediately. The workflow reads one year of company sales data from Neon in stable pages, computes totals by month/product/customer, saves a draft report, sleeps, waits for manager approval, re-checks authority, then publishes. Tenant identity comes from the verified token; no org/user IDs are accepted. Use get_report_status to check progress.",
      inputSchema: {
        year: z.number().int().min(1900).max(9999).optional().describe("Calendar year to report. Defaults to the current UTC year."),
        idempotencyKey: z.string().min(1).max(100).optional().describe("Optional stable key to make duplicate starts return the same run."),
        confirmationToken: z.string().max(4000).optional().describe("Sealed confirmation token returned by a prior input_required response. Required before starting expensive report generation."),
      },
      outputSchema: {
        result: z.object({
          runId: z.string().optional(),
          workflowName: z.string().optional(),
          status: z.string(),
          year: z.number().optional(),
          orgScoped: z.boolean().optional(),
          kind: z.string().optional(),
          confirmationToken: z.string().optional(),
          estimatedUsageCost: z.number().optional(),
        }).passthrough(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ year, idempotencyKey, confirmationToken }) => {
      const limit = await checkWriteLimit(env, ctx);
      if (!limit.allowed) return rateLimitError(limit);
      if (!env.SALES_REPORT_WORKFLOW) return fail("The sales report Workflow binding is not configured.");
      const { getAuthDb } = await import('./auth'); const authDb = getAuthDb(env as any);

      const memberRole = await getMemberRole(authDb as any, ctx.orgId, ctx.userId);
      if (!roleMayStartReport(memberRole)) return fail(NOT_FOUND);

      const reportYear = year ?? new Date().getUTCFullYear();

      const secret = (env as any).BILLING_REQUEST_STATE_SECRET || (env as any).BETTER_AUTH_SECRET;
      const actionArgs = { year: reportYear, idempotencyKey: idempotencyKey ?? null };
      if (!confirmationToken) {
        if (!secret) return fail("Confirmation secret is not configured.");
        const token = await sealRequestState(secret, { orgId: ctx.orgId, userId: ctx.userId, tool: "start_sales_report", action: "confirm_start_sales_report", args: actionArgs, ttlMs: 10 * 60 * 1000 });
        return ok("Confirmation required before starting sales report.", { kind: "input_required", mode: "form", status: "input_required", tool: "start_sales_report", message: `Starting sales report for ${reportYear} is an expensive action. Estimated usage cost: 1 tool call plus workflow/report runtime resources. Confirm to proceed.`, estimatedUsageCost: 1, confirmationToken: token, result: { status: "input_required", confirmationToken: token, year: reportYear } });
      }
      if (!secret) return fail("Confirmation secret is not configured.");
      const verified = await verifyRequestState(secret, confirmationToken, { orgId: ctx.orgId, userId: ctx.userId, tool: "start_sales_report", action: "confirm_start_sales_report", args: actionArgs });
      if (!verified.ok) return fail(`Report confirmation invalid or expired (${verified.reason}). Please retry to get a new confirmation token.`);
      const requestId = crypto.randomUUID();
      const runId = await computeRunId({ orgId: ctx.orgId, userId: ctx.userId, year: reportYear, requestId, idempotencyKey });
      const reportId = runId;
      const envelope = tenantEnvelope(ctx, requestId);
      const params: SalesReportParams = {
        orgId: envelope.orgId,
        userId: envelope.userId,
        requestedByUserId: ctx.userId,
        requestId: envelope.requestId,
        requestedAt: new Date().toISOString(),
        tenantTier: ctx.tier,
        year: reportYear,
        runId,
        reportId,
        workflowName: WORKFLOW_NAME,
        approvalTimeout: APPROVAL_TIMEOUT,
        pageSize: SALES_REPORT_PAGE_SIZE,
      };

      try {
        // Insert tenant-owned mapping first so status/approval cannot target another company's run.
        const inserted = await withTenant(env, ctx, async (tx) => {
          const result = await tx.query(
            `INSERT INTO reports (org_id, report_id, run_id, requested_by_user_id, request_id, idempotency_key, workflow_name, year, status, current_step)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'queued', 'queued')
             ON CONFLICT (org_id, report_id) DO NOTHING
             RETURNING run_id`,
            [ctx.orgId, reportId, runId, ctx.userId, requestId, idempotencyKey ?? null, WORKFLOW_NAME, reportYear],
          );
          return result.rows.length > 0;
        });

        if (!inserted) {
          const existing = await getReportForTenant(env, ctx, runId);
          if (existing) {
            return ok(`Sales report ${runId} already exists.`, {
              result: { runId, workflowName: WORKFLOW_NAME, status: existing.status, year: Number(existing.year), orgScoped: true },
            });
          }
        }

        try {
          await env.SALES_REPORT_WORKFLOW.create({ id: runId, params });
        } catch (error) {
          // Idempotent duplicate create: another copy may have created the same instance.
          const message = safeError(error);
          if (!message.includes("already_exists")) {
            await withTenant(env, ctx, async (tx) => {
              await tx.query(
                `UPDATE reports SET status = 'failed', current_step = 'failed', error = $3, updated_at = now() WHERE org_id = $1 AND report_id = $2`,
                [ctx.orgId, reportId, message.slice(0, 1000)],
              );
            });
            return fail(`Could not start workflow: ${message}`);
          }
        }

        return ok(`Sales report ${runId} started.`, {
          result: { runId, workflowName: WORKFLOW_NAME, status: "queued", year: reportYear, orgScoped: true },
        });
      } catch (error) {
        return fail(`Could not start workflow: ${safeError(error)}`);
      }
    },
  );

  server.registerTool(
    "get_report_status",
    {
      title: "Get sales report status",
      description:
        "Get status for a sales report run in the signed-in user's company. Returns current step, any error, instance status, and when finished a short report summary. Requires current organization membership. Runs are scoped by org_id and run ID; other companies' runs return Not found.",
      inputSchema: { runId: workflowRunId },
      outputSchema: {
        result: z.object({
          runId: z.string(),
          workflowName: z.string(),
          status: z.string(),
          instanceStatus: z.string(),
          currentStep: z.string(),
          finished: z.boolean(),
          published: z.boolean(),
          refused: z.boolean(),
          year: z.number(),
          refusalReason: z.string().nullable(),
          error: z.string().nullable(),
          summary: z.unknown().optional(),
          report: z.unknown().optional(),
        }),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ runId }) => {
      if (!(await checkCurrentMember(env, ctx))) return fail(NOT_FOUND);
      try {
        const report = await getReportForTenant(env, ctx, runId);
        if (!report) return fail(NOT_FOUND);
        const instance = await getWorkflowStatus(env, runId);
        let taskRecord = await getTaskForTenant(env, ctx, runId);
        if (taskRecord) taskRecord = await syncTaskFromWorkflow(env as any, ctx, taskRecord);
        const finished = ["published", "refused", "failed"].includes(report.status) || ["complete", "errored", "terminated"].includes(instance.status);
        const result = {
          runId: report.run_id,
          workflowName: report.workflow_name,
          status: report.status,
          instanceStatus: instance.status,
          currentStep: report.current_step,
          finished,
          published: report.published,
          refused: report.status === "refused",
          year: Number(report.year),
          refusalReason: report.refusal_reason,
          error: report.error ?? instance.error?.message ?? null,
          summary: report.summary ?? undefined,
          report: finished && report.report ? report.report : undefined,
          task: taskRecord ? toMcpTask(taskRecord) : undefined,
        };
        return ok(`Sales report ${runId}: ${report.status}/${instance.status} at ${report.current_step}.`, { result, title: "Sales report", subtitle: `${runId} ? ${report.status}`, summary: `Workflow: ${instance.status}. Current step: ${report.current_step}. Year: ${report.year}.`, sections: [{ heading: "Status", items: [`Report: ${report.status}`, `Workflow: ${instance.status}`, `Step: ${report.current_step}`, `Year: ${report.year}`, `Published: ${report.published}`] }] }, { ui: { resourceUri: WIDGET_URIS.report } });
      } catch (error) {
        console.error("get_report_status", safeError(error));
        return fail("The request could not be completed.");
      }
    },
  );

  server.registerTool(
    "approve_report",
    {
      title: "Approve a sales report",
      description:
        "Approve a sales report run and send the report-approval event to the workflow. Only a current admin/owner of the signed-in user's company can approve. The workflow re-checks immediately before publishing that the approver is still admin/owner and the run starter is still a member.",
      inputSchema: {
        runId: workflowRunId,
        note: z.string().max(1000).optional().describe("Optional approval note."),
      },
      outputSchema: {
        result: z.object({
          runId: z.string(),
          eventType: z.string(),
          accepted: z.boolean(),
          alreadyApproved: z.boolean().optional(),
        }),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ runId, note }) => {
      const limit = await checkWriteLimit(env, ctx);
      if (!limit.allowed) return rateLimitError(limit);
      if (!env.SALES_REPORT_WORKFLOW) return fail("The sales report Workflow binding is not configured.");
      if (!(await checkCurrentMember(env, ctx, true))) return fail(NOT_FOUND);

      try {
        const report = await getReportForTenant(env, ctx, runId);
        if (!report) return fail(NOT_FOUND);
        if (report.published || report.status === "published") {
          return ok(`Sales report ${runId} is already approved/published.`, { result: { runId, eventType: APPROVAL_EVENT_TYPE, accepted: true, alreadyApproved: true } });
        }
        if (report.status === "refused" || report.status === "failed") return fail(`Report is ${report.status}.`);

        const payload = approvalEventSchema.parse({
          orgId: ctx.orgId,
          userId: ctx.userId,
          requestId: crypto.randomUUID(),
          approvedAt: new Date().toISOString(),
          note,
        });

        const instance = await env.SALES_REPORT_WORKFLOW.get(runId);
        await instance.sendEvent({ type: APPROVAL_EVENT_TYPE, payload });
        return ok(`Approval event sent for ${runId}.`, { result: { runId, eventType: APPROVAL_EVENT_TYPE, accepted: true } });
      } catch (error) {
        return fail(`Could not approve report: ${safeError(error)}`);
      }
    },
  );

  // Compatibility tool wrappers for clients that don't call MCP Tasks protocol methods directly.
  server.registerTool(
    "tasks_get",
    {
      title: "Get MCP task status",
      description: "Compatibility wrapper for tasks/get. Returns the current task status for a task owned by the caller in the current company.",
      inputSchema: { taskId: z.string().min(1).max(200).describe("Task ID returned by generate_sales_report.") },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ taskId }) => {
      const res = await handleTaskGet(env as any, ctx, 1, { taskId });
      if ((res as any).error) return fail((res as any).error.message ?? "Not found.");
      return ok(`Task ${taskId} status.`, { result: (res as any).result }, { ui: { resourceUri: WIDGET_URIS.taskStatus } });
    },
  );

  server.registerTool(
    "tasks_cancel",
    {
      title: "Cancel MCP task",
      description: "Compatibility wrapper for tasks/cancel. Cancels a running task owned by the caller and terminates its Workflow instance.",
      inputSchema: { taskId: z.string().min(1).max(200).describe("Task ID to cancel.") },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ taskId }) => {
      const res = await handleTaskCancel(env as any, ctx, 1, { taskId });
      if ((res as any).error) return fail((res as any).error.message ?? "Not found.");
      return ok(`Task ${taskId} cancellation requested.`, { result: (res as any).result }, { ui: { resourceUri: WIDGET_URIS.taskStatus } });
    },
  );

  server.registerTool(
    "tasks_update",
    {
      title: "Update MCP task (respond to input_required)",
      description: "Compatibility wrapper for tasks/update. Sends input responses for an input_required task owned by the caller. Use for report confirmation prompts.",
      inputSchema: {
        taskId: z.string().min(1).max(200).describe("Task ID requiring input."),
        inputResponses: z.record(z.string().max(100), z.unknown()).optional().describe("Input responses, e.g. { approved: true, note: 'ok' }"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ taskId, inputResponses }) => {
      const res = await handleTaskUpdate(env as any, ctx, 1, { taskId, inputResponses });
      if ((res as any).error) return fail((res as any).error.message ?? "Could not update task.");
      return ok(`Task ${taskId} input submitted.`, { result: (res as any).result ?? { accepted: true, taskId } });
    },
  );
}
