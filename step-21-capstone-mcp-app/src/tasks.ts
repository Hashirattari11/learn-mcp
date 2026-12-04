import { z } from "zod";
import { forTenant, getTenantClient, type DbEnv, type Queryable } from "./db/pg-client";
import { getMemberRole, roleMayStartReport } from "./workflows";
import { tenantEnvelope, type TenantContext } from "./tenant";

export const TASKS_EXTENSION = "io.modelcontextprotocol/tasks";
export const TASK_POLL_INTERVAL_MS = 2000;
export const TASK_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const taskStatusSchema = z.enum(["working", "input_required", "completed", "failed", "cancelled"]);
export type TaskStatus = z.infer<typeof taskStatusSchema>;

export type TaskRecord = {
  org_id: string;
  task_id: string;
  workflow_instance_id: string;
  workflow_name: string;
  tool_name: string;
  requested_by_user_id: string;
  request_id: string;
  status: TaskStatus;
  current_step: string;
  progress_message: string | null;
  progress_current: number | null;
  progress_total: number | null;
  input_request_id: string | null;
  input_request: unknown;
  input_response: unknown;
  result: unknown;
  error: unknown;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  ttl_ms: number | null;
  poll_interval_ms: number | null;
};

type TaskEnv = DbEnv & { SALES_REPORT_WORKFLOW?: Workflow<unknown> };

async function withTenant<T>(env: DbEnv, ctx: TenantContext, fn: (tx: Queryable) => Promise<T>): Promise<T> {
  const client = await getTenantClient(env, ctx.tier);
  return forTenant(client, ctx.orgId, fn);
}

export function isTerminalStatus(status: TaskStatus): boolean {
  return status === "completed" || status === "failed" || status === "cancelled";
}

export function toMcpTask(record: TaskRecord) {
  const task: Record<string, unknown> = {
    taskId: record.task_id,
    status: record.status,
    ttlMs: record.ttl_ms ?? TASK_TTL_MS,
    pollIntervalMs: record.poll_interval_ms ?? TASK_POLL_INTERVAL_MS,
    createdAt: record.created_at,
    updatedAt: record.updated_at,
    statusMessage: record.progress_message ?? undefined,
  };
  if (record.progress_current != null || record.progress_total != null) {
    task.progress = {
      current: record.progress_current ?? 0,
      total: record.progress_total ?? undefined,
      message: record.progress_message ?? undefined,
    };
  }
  if (record.status === "input_required" && record.input_request) {
    task.inputRequests = record.input_request;
  }
  if (record.status === "completed" && record.result != null) {
    task.result = record.result;
  }
  if (record.status === "failed" && record.error != null) {
    task.error = record.error;
  }
  return task;
}

export async function createTaskRecord(env: DbEnv, ctx: TenantContext, params: {
  taskId: string; workflowInstanceId: string; workflowName: string; toolName: string; requestId: string;
}): Promise<TaskRecord> {
  return withTenant(env, ctx, async (tx) => {
    const r = await tx.query(
      `INSERT INTO mcp_tasks (org_id, task_id, workflow_instance_id, workflow_name, tool_name, requested_by_user_id, request_id, status, current_step, ttl_ms, poll_interval_ms)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'working','queued',$8,$9)
       ON CONFLICT (org_id, task_id) DO UPDATE SET updated_at = now()
       RETURNING *`,
      [ctx.orgId, params.taskId, params.workflowInstanceId, params.workflowName, params.toolName, ctx.userId, params.requestId, TASK_TTL_MS, TASK_POLL_INTERVAL_MS],
    );
    return r.rows[0] as unknown as TaskRecord;
  });
}

export async function getTaskForTenant(env: DbEnv, ctx: TenantContext, taskId: string): Promise<TaskRecord | null> {
  return withTenant(env, ctx, async (tx) => {
    const r = await tx.query(`SELECT * FROM mcp_tasks WHERE org_id=$1 AND task_id=$2 LIMIT 1`, [ctx.orgId, taskId]);
    return (r.rows[0] as unknown as TaskRecord | undefined) ?? null;
  });
}

export async function updateTaskProgress(env: DbEnv, ctxOrOrg: TenantContext | { orgId: string; tier: TenantContext["tier"] }, taskId: string, patch: {
  status?: TaskStatus; currentStep?: string; progressMessage?: string | null; progressCurrent?: number | null; progressTotal?: number | null;
  inputRequestId?: string | null; inputRequest?: unknown; result?: unknown; error?: unknown; completedAt?: boolean;
}): Promise<void> {
  const ctx = ctxOrOrg as TenantContext;
  await withTenant(env, ctx, async (tx) => {
    const sets: string[] = ["updated_at = now()"];
    const vals: unknown[] = [ctx.orgId, taskId];
    const add = (col: string, val: unknown) => { vals.push(val); sets.push(`${col} = $${vals.length}`); };
    if (patch.status) add("status", patch.status);
    if (patch.currentStep !== undefined) add("current_step", patch.currentStep);
    if (patch.progressMessage !== undefined) add("progress_message", patch.progressMessage);
    if (patch.progressCurrent !== undefined) add("progress_current", patch.progressCurrent);
    if (patch.progressTotal !== undefined) add("progress_total", patch.progressTotal);
    if (patch.inputRequestId !== undefined) add("input_request_id", patch.inputRequestId);
    if (patch.inputRequest !== undefined) add("input_request", patch.inputRequest == null ? null : JSON.stringify(patch.inputRequest));
    if (patch.result !== undefined) add("result", patch.result == null ? null : JSON.stringify(patch.result));
    if (patch.error !== undefined) add("error", patch.error == null ? null : JSON.stringify(patch.error));
    if (patch.completedAt) sets.push("completed_at = now()");
    await tx.query(`UPDATE mcp_tasks SET ${sets.join(", ")} WHERE org_id=$1 AND task_id=$2`, vals);
  });
}

export async function setTaskInputResponse(env: DbEnv, ctx: TenantContext, taskId: string, response: unknown): Promise<void> {
  await withTenant(env, ctx, async (tx) => {
    await tx.query(
      `UPDATE mcp_tasks SET input_response = $3::jsonb, updated_at = now() WHERE org_id=$1 AND task_id=$2`,
      [ctx.orgId, taskId, JSON.stringify(response)],
    );
  });
}

function jsonRpcError(id: unknown, code: number, message: string) {
  return { jsonrpc: "2.0" as const, id: id ?? null, error: { code, message } };
}

function jsonRpcResult(id: unknown, result: unknown) {
  return { jsonrpc: "2.0" as const, id, result };
}

export async function syncTaskFromWorkflow(env: TaskEnv, ctx: TenantContext, record: TaskRecord): Promise<TaskRecord> {
  if (isTerminalStatus(record.status) || !env.SALES_REPORT_WORKFLOW) return record;
  try {
    const instance = await env.SALES_REPORT_WORKFLOW.get(record.workflow_instance_id);
    const status = await instance.status();
    // Workflow status mapping: queued/running/waiting/paused -> working or input_required from DB; complete/errored/terminated -> terminal
    if (status.status === "complete") {
      const result = status.output ?? record.result;
      await updateTaskProgress(env, ctx, record.task_id, { status: "completed", currentStep: "completed", result, completedAt: true, inputRequest: null, inputRequestId: null });
    } else if (status.status === "errored") {
      await updateTaskProgress(env, ctx, record.task_id, { status: "failed", currentStep: "failed", error: { message: status.error?.message ?? "Workflow failed" }, completedAt: true });
    } else if (status.status === "terminated") {
      await updateTaskProgress(env, ctx, record.task_id, { status: "cancelled", currentStep: "cancelled", completedAt: true });
    }
  } catch {
    // ignore sync errors; DB state remains source for tenant-verified record
  }
  return (await getTaskForTenant(env, ctx, record.task_id)) ?? record;
}

export async function handleTaskGet(env: TaskEnv, ctx: TenantContext, id: unknown, params: any) {
  const taskId = typeof params?.taskId === "string" ? params.taskId : "";
  if (!taskId) return jsonRpcError(id, -32602, "taskId is required");
  const { getAuthDb } = await import('./auth'); const member = await getMemberRole(getAuthDb(env as any) as any, ctx.orgId, ctx.userId);
  if (!roleMayStartReport(member)) return jsonRpcError(id, -32000, "Not found.");
  let record = await getTaskForTenant(env, ctx, taskId);
  if (!record || record.requested_by_user_id !== ctx.userId) return jsonRpcError(id, -32000, "Not found.");
  record = await syncTaskFromWorkflow(env, ctx, record);
  return jsonRpcResult(id, { task: toMcpTask(record) });
}

export async function handleTaskCancel(env: TaskEnv, ctx: TenantContext, id: unknown, params: any) {
  const taskId = typeof params?.taskId === "string" ? params.taskId : "";
  if (!taskId) return jsonRpcError(id, -32602, "taskId is required");
  const { getAuthDb } = await import('./auth'); const member = await getMemberRole(getAuthDb(env as any) as any, ctx.orgId, ctx.userId);
  if (!roleMayStartReport(member)) return jsonRpcError(id, -32000, "Not found.");
  const record = await getTaskForTenant(env, ctx, taskId);
  if (!record || record.requested_by_user_id !== ctx.userId) return jsonRpcError(id, -32000, "Not found.");
  if (isTerminalStatus(record.status)) {
    return jsonRpcResult(id, { task: toMcpTask(record) });
  }
  if (env.SALES_REPORT_WORKFLOW) {
    try {
      const instance = await env.SALES_REPORT_WORKFLOW.get(record.workflow_instance_id);
      await instance.terminate();
    } catch { /* instance may already be terminal */ }
  }
  await updateTaskProgress(env, ctx, taskId, { status: "cancelled", currentStep: "cancelled", completedAt: true, progressMessage: "Cancelled by user." });
  const updated = await getTaskForTenant(env, ctx, taskId);
  return jsonRpcResult(id, { task: toMcpTask(updated!) });
}

const taskUpdateSchema = z.object({
  taskId: z.string().min(1),
  inputResponses: z.record(z.string(), z.unknown()).optional(),
});

export async function handleTaskUpdate(env: TaskEnv, ctx: TenantContext, id: unknown, params: any) {
  const parsed = taskUpdateSchema.safeParse(params);
  if (!parsed.success) return jsonRpcError(id, -32602, "Invalid tasks/update params");
  const { taskId, inputResponses } = parsed.data;
  const { getAuthDb } = await import('./auth'); const member = await getMemberRole(getAuthDb(env as any) as any, ctx.orgId, ctx.userId);
  if (!roleMayStartReport(member)) return jsonRpcError(id, -32000, "Not found.");
  let record = await getTaskForTenant(env, ctx, taskId);
  if (!record) return jsonRpcError(id, -32000, "Not found.");
  if (record.requested_by_user_id !== ctx.userId) return jsonRpcError(id, -32000, "Not found.");
  if (record.status !== "input_required") return jsonRpcResult(id, {});

  // Re-check membership/authorization before resuming consequential work
  const currentRole = await getMemberRole(getAuthDb(env as any) as any, ctx.orgId, ctx.userId);
  if (!roleMayStartReport(currentRole)) {
    await updateTaskProgress(env, ctx, taskId, { status: "cancelled", currentStep: "cancelled", completedAt: true, progressMessage: "User is no longer a member of this company." });
    if (env.SALES_REPORT_WORKFLOW) { try { await (await env.SALES_REPORT_WORKFLOW.get(record.workflow_instance_id)).terminate(); } catch {} }
    return jsonRpcResult(id, {});
  }

  const response = inputResponses ?? {};
  await setTaskInputResponse(env, ctx, taskId, response);
  // send event to workflow - the workflow waits for report-confirmation
  if (env.SALES_REPORT_WORKFLOW) {
    try {
      const instance = await env.SALES_REPORT_WORKFLOW.get(record.workflow_instance_id);
      await instance.sendEvent({
        type: "report-confirmation",
        payload: {
          orgId: ctx.orgId,
          userId: ctx.userId,
          requestId: crypto.randomUUID(),
          approved: !!(response.approved ?? response.confirm ?? response.proceed),
          note: typeof response.note === "string" ? response.note : undefined,
        },
      });
      await updateTaskProgress(env, ctx, taskId, { status: "working", currentStep: "resuming after confirmation", progressMessage: "Confirmation received; resuming workflow.", inputRequest: null, inputRequestId: null });
    } catch (e) {
      return jsonRpcError(id, -32000, "Could not deliver task input.");
    }
  }
  return jsonRpcResult(id, {});
}

export function taskCapabilities() {
  return { [TASKS_EXTENSION]: {} };
}
