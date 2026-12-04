import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import { z } from "zod";
import { forTenant, getTenantClient, type DbEnv, type Queryable } from "./db/pg-client";
import type { TenantTier } from "./tenant";
import { ensureBillingRow, isActiveSubscription } from "./billing";

export const WORKFLOW_NAME = "generate_sales_report";
export const APPROVAL_EVENT_TYPE = "report-approval";
export const REPORT_CONFIRMATION_EVENT_TYPE = "report-confirmation";
export const APPROVAL_TIMEOUT = "7 days";
export const SALES_REPORT_PAGE_SIZE = 500;

export const STEP_NAMES = {
  verifyStarterMembership: "verify starter membership",
  readOrderPagePrefix: "read orders page",
  computeSummaries: "compute totals by month product customer",
  saveDraftReport: "save draft report",
  settleBeforeApproval: "settle before approval",
  waitForManagerApproval: "wait for manager approval",
  recheckPublishAuthority: "recheck publish authority",
  publish: "publish report",
  recordRefusal: "record refusal",
  recordFailure: "record workflow failure",
} as const;

const RETRY_CONFIG = {
  retries: { limit: 3, delay: "10 seconds", backoff: "exponential" },
  timeout: "5 minutes",
} as const;

export const tenantTierSchema = z.enum(["shared", "enterprise"]);

export const salesReportParamsSchema = z.object({
  orgId: z.string().min(1),
  userId: z.string().min(1),
  requestedByUserId: z.string().min(1),
  requestId: z.string().min(1),
  requestedAt: z.string().min(1),
  tenantTier: tenantTierSchema.default("shared"),
  year: z.number().int().min(1900).max(9999),
  runId: z.string().min(1).max(100),
  reportId: z.string().min(1).max(100),
  workflowName: z.literal(WORKFLOW_NAME).default(WORKFLOW_NAME),
  approvalTimeout: z.literal(APPROVAL_TIMEOUT).default(APPROVAL_TIMEOUT),
  pageSize: z.number().int().min(1).max(1000).default(SALES_REPORT_PAGE_SIZE),
});

export type SalesReportParams = z.infer<typeof salesReportParamsSchema>;

export const approvalEventSchema = z.object({
  orgId: z.string().min(1),
  userId: z.string().min(1),
  requestId: z.string().min(1),
  approvedAt: z.string().min(1),
  note: z.string().max(1000).optional(),
});

export type ApprovalEvent = z.infer<typeof approvalEventSchema>;

export type OrderLinePage = { rows: OrderLine[]; hasMore: boolean };
export type PublishResult = { published: boolean; refused?: boolean; reason?: string };

export type SalesReportWorkflowResult = {
  published: boolean;
  refused?: boolean;
  reason?: string;
  runId: string;
  orgId: string;
  year: number;
  summary?: SalesSummary;
};

export interface OrderLine {
  org_id: string;
  order_id: string;
  order_date: string;
  customer_id: string;
  customer_name: string;
  product_id: string;
  product_name: string;
  category_id: string;
  quantity: number;
  unit_price: number;
  line_revenue: number;
}

export interface MoneyTotal {
  key: string;
  label: string;
  revenue: number;
  units: number;
  orderCount: number;
  orderLineCount: number;
}

export interface SalesSummary {
  year: number;
  orderCount: number;
  orderLineCount: number;
  totalUnits: number;
  totalRevenue: number;
  byMonth: MoneyTotal[];
  byProduct: MoneyTotal[];
  byCustomer: MoneyTotal[];
}

export type WorkflowEnv = DbEnv;

function money(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function addMoney(map: Map<string, MoneyTotal>, key: string, label: string, line: OrderLine): void {
  const current = map.get(key) ?? { key, label, revenue: 0, units: 0, orderCount: 0, orderLineCount: 0, __orders: new Set<string>() };
  const withOrders = current as MoneyTotal & { __orders: Set<string> };
  withOrders.revenue = money(withOrders.revenue + line.line_revenue);
  withOrders.units += line.quantity;
  withOrders.orderLineCount += 1;
  withOrders.__orders.add(line.order_id);
  withOrders.orderCount = withOrders.__orders.size;
  map.set(key, withOrders);
}

function cleanTotal(total: MoneyTotal): MoneyTotal {
  return {
    key: total.key,
    label: total.label,
    revenue: total.revenue,
    units: total.units,
    orderCount: total.orderCount,
    orderLineCount: total.orderLineCount,
  };
}

function sortedTotals(map: Map<string, MoneyTotal>): MoneyTotal[] {
  return [...map.values()]
    .map(cleanTotal)
    .sort((a, b) => b.revenue - a.revenue || a.key.localeCompare(b.key));
}

/** Pure, deterministic summary used inside a durable step. */
export function computeSalesSummary(year: number, lines: OrderLine[]): SalesSummary {
  const orders = new Set<string>();
  const byMonth = new Map<string, MoneyTotal>();
  const byProduct = new Map<string, MoneyTotal>();
  const byCustomer = new Map<string, MoneyTotal>();
  let totalUnits = 0;
  let totalRevenue = 0;

  for (const line of lines) {
    orders.add(line.order_id);
    totalUnits += line.quantity;
    totalRevenue = money(totalRevenue + line.line_revenue);
    const month = line.order_date.slice(0, 7);
    addMoney(byMonth, month, month, line);
    addMoney(byProduct, line.product_id, line.product_name, line);
    addMoney(byCustomer, line.customer_id, line.customer_name, line);
  }

  const byMonthSorted = [...byMonth.values()].map(cleanTotal).sort((a, b) => a.key.localeCompare(b.key));
  return {
    year,
    orderCount: orders.size,
    orderLineCount: lines.length,
    totalUnits,
    totalRevenue: money(totalRevenue),
    byMonth: byMonthSorted,
    byProduct: sortedTotals(byProduct),
    byCustomer: sortedTotals(byCustomer),
  };
}

function normalizeOrderLine(row: Record<string, unknown>): OrderLine {
  const quantity = Number(row.quantity ?? 0);
  const unitPrice = Number(row.unit_price ?? 0);
  return {
    org_id: String(row.org_id),
    order_id: String(row.order_id),
    order_date: String(row.order_date).slice(0, 10),
    customer_id: String(row.customer_id),
    customer_name: String(row.customer_name ?? ""),
    product_id: String(row.product_id),
    product_name: String(row.product_name ?? ""),
    category_id: String(row.category_id ?? ""),
    quantity,
    unit_price: unitPrice,
    line_revenue: money(quantity * unitPrice),
  };
}

/** Read one stable page. `page` is 1-based; ordering makes retries idempotent. */
export async function readOrdersPage(
  tx: Queryable,
  orgId: string,
  year: number,
  page: number,
  pageSize: number,
): Promise<{ rows: OrderLine[]; hasMore: boolean }> {
  const start = `${year}-01-01`;
  const end = `${year + 1}-01-01`;
  const offset = (page - 1) * pageSize;
  const result = await tx.query(
    `SELECT o.org_id, o.order_id, o.order_date::text AS order_date,
            o.customer_id, c.name AS customer_name,
            oi.product_id, p.name AS product_name, p.category_id,
            oi.quantity, oi.unit_price::text AS unit_price
     FROM orders o
     JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
     JOIN customers c ON c.org_id = o.org_id AND c.customer_id = o.customer_id
     JOIN products p ON p.org_id = o.org_id AND p.product_id = oi.product_id
     WHERE o.org_id = $1 AND o.order_date >= $2::date AND o.order_date < $3::date
     ORDER BY o.order_date ASC, o.order_id ASC, oi.product_id ASC
     LIMIT $4 OFFSET $5`,
    [orgId, start, end, pageSize + 1, offset],
  );
  const hasMore = result.rows.length > pageSize;
  return { rows: result.rows.slice(0, pageSize).map(normalizeOrderLine), hasMore };
}

export async function getMemberRole(db: { prepare: (sql: string) => any } | undefined, orgId: string, userId: string): Promise<string | null> {
  if (!db) return null;
  const row = await db
    .prepare('SELECT "role" AS role FROM "member" WHERE "organizationId" = ? AND "userId" = ? LIMIT 1')
    .bind(orgId, userId)
    .first();
  return (row as any)?.role ?? null;
}

export function roleMayStartReport(role: string | null): boolean {
  return typeof role === "string" && role.trim().length > 0;
}

export function roleMayApprove(role: string | null): boolean {
  if (!role) return false;
  return role.split(",").map((r) => r.trim()).some((r) => r === "admin" || r === "owner");
}

export async function checkStarterMember(env: WorkflowEnv, orgId: string, userId: string): Promise<boolean> {
  const role = await getMemberRole((env as any).__authDb ?? (await import('./auth')).getAuthDb(env as any), orgId, userId);
  return roleMayStartReport(role);
}

async function withTenant<T>(env: WorkflowEnv, tier: TenantTier, orgId: string, fn: (tx: Queryable) => Promise<T>): Promise<T> {
  const client = await getTenantClient(env, tier);
  return forTenant(client, orgId, fn);
}

async function syncTask(env: WorkflowEnv, payload: SalesReportParams, patch: { status?: string; currentStep?: string; progressMessage?: string | null; result?: unknown; error?: unknown; terminal?: boolean }) {
  await withTenant(env, payload.tenantTier, payload.orgId, async (tx) => {
    const sets: string[] = ["updated_at = now()"];
    const vals: unknown[] = [payload.orgId, payload.runId];
    const add = (col: string, val: unknown) => { vals.push(val); sets.push(`${col} = $${vals.length}`); };
    if (patch.status) add("status", patch.status);
    if (patch.currentStep !== undefined) add("current_step", patch.currentStep);
    if (patch.progressMessage !== undefined) add("progress_message", patch.progressMessage);
    if (patch.result !== undefined) add("result", patch.result == null ? null : JSON.stringify(patch.result));
    if (patch.error !== undefined) add("error", patch.error == null ? null : JSON.stringify(patch.error));
    if (patch.terminal) sets.push("completed_at = now()");
    await tx.query(`UPDATE mcp_tasks SET ${sets.join(", ")} WHERE org_id=$1 AND workflow_instance_id=$2`, vals);
  }).catch(() => { /* task row may not exist for fallback-only runs */ });
}

async function recordStep(env: WorkflowEnv, payload: SalesReportParams, stepName: string, status: string): Promise<void> {
  await withTenant(env, payload.tenantTier, payload.orgId, async (tx) => {
    await tx.query(
      `UPDATE reports SET current_step = $3, status = $4, updated_at = now()
       WHERE org_id = $1 AND report_id = $2 AND status NOT IN ('refused', 'failed')`,
      [payload.orgId, payload.reportId, stepName, status],
    );
  });
  await syncTask(env, payload, { status: status === "awaiting_approval" ? "working" : status === "published" ? "completed" : status === "refused" ? "cancelled" : status === "failed" ? "failed" : "working", currentStep: stepName, progressMessage: stepName, terminal: ["published","refused","failed"].includes(status) });
}

async function markRefused(env: WorkflowEnv, payload: SalesReportParams, reason: string): Promise<void> {
  await withTenant(env, payload.tenantTier, payload.orgId, async (tx) => {
    await tx.query(
      `UPDATE reports SET status = 'refused', current_step = 'refused', published = false,
              refusal_reason = $3, updated_at = now()
       WHERE org_id = $1 AND report_id = $2`,
      [payload.orgId, payload.reportId, reason],
    );
  });
  await syncTask(env, payload, { status: "cancelled", currentStep: "refused", progressMessage: reason, error: { message: reason }, terminal: true });
}

async function markFailed(env: WorkflowEnv, payload: SalesReportParams, errorMessage: string): Promise<void> {
  await withTenant(env, payload.tenantTier, payload.orgId, async (tx) => {
    await tx.query(
      `UPDATE reports SET status = 'failed', current_step = 'failed', published = false,
              error = $3, updated_at = now()
       WHERE org_id = $1 AND report_id = $2 AND status NOT IN ('refused', 'published')`,
      [payload.orgId, payload.reportId, errorMessage.slice(0, 2000)],
    );
  });
  await syncTask(env, payload, { status: "failed", currentStep: "failed", progressMessage: errorMessage.slice(0, 500), error: { message: errorMessage.slice(0, 500) }, terminal: true });
}

async function saveDraftReport(env: WorkflowEnv, payload: SalesReportParams, summary: SalesSummary): Promise<void> {
  const member = await checkStarterMember(env, payload.orgId, payload.requestedByUserId);
  if (!member) {
    await markRefused(env, payload, "The user who started this run is no longer a member of this company.");
    throw new NonRetryableError("STARTER_NOT_MEMBER");
  }

  const report = {
    workflowName: WORKFLOW_NAME,
    runId: payload.runId,
    orgId: payload.orgId,
    year: payload.year,
    generatedAt: new Date().toISOString(),
    source: "neon.orders + neon.order_items",
    totals: summary,
    byMonth: summary.byMonth,
    byProduct: summary.byProduct,
    byCustomer: summary.byCustomer,
  };

  await withTenant(env, payload.tenantTier, payload.orgId, async (tx) => {
    await tx.query(
      `UPDATE reports SET status = 'awaiting_approval', current_step = $3, published = false,
              totals = $4::jsonb, summary = $5::jsonb, report = $6::jsonb, updated_at = now()
       WHERE org_id = $1 AND report_id = $2 AND status NOT IN ('refused', 'failed', 'published')`,
      [payload.orgId, payload.reportId, STEP_NAMES.waitForManagerApproval, JSON.stringify(summary), JSON.stringify(summary), JSON.stringify(report)],
    );
  });
}

async function publishReport(env: WorkflowEnv, payload: SalesReportParams, approval: ApprovalEvent): Promise<{ published: boolean; refused?: boolean; reason?: string }> {
  // Right before publishing, re-check billing entitlement and authority in DB.
  const billing = await checkBillingEntitled(env, payload.orgId, payload.tenantTier);
  if (!billing.ok) {
    const reason = billing.reason ?? "The company's subscription is not active.";
    await markRefused(env, payload, reason);
    return { published: false, refused: true, reason };
  }
  // Re-check that approver is still admin and starter is still a member.
  const approverRole = await getMemberRole((env as any).__authDb ?? (await import('./auth')).getAuthDb(env as any), payload.orgId, approval.userId);
  if (!roleMayApprove(approverRole)) {
    const reason = "Approver is no longer an admin/owner of this company.";
    await markRefused(env, payload, reason);
    return { published: false, refused: true, reason };
  }
  const starterStillMember = await checkStarterMember(env, payload.orgId, payload.requestedByUserId);
  if (!starterStillMember) {
    const reason = "The user who started this run is no longer a member of this company.";
    await markRefused(env, payload, reason);
    return { published: false, refused: true, reason };
  }

  return withTenant(env, payload.tenantTier, payload.orgId, async (tx) => {
    // Re-read inside transaction immediately before write. RLS still applies.
    const current = await tx.query(`SELECT status, published FROM reports WHERE org_id = $1 AND report_id = $2`, [payload.orgId, payload.reportId]);
    const row = current.rows[0];
    if (!row) return { published: false, refused: true, reason: "Report not found." };
    if (row.published === true || row.status === "published") return { published: true };

    await tx.query(
      `UPDATE reports SET status = 'published', current_step = 'published', published = true,
              published_at = COALESCE(published_at, now()), approved_by_user_id = $3, approved_at = now(),
              updated_at = now()
       WHERE org_id = $1 AND report_id = $2 AND status NOT IN ('refused', 'published')`,
      [payload.orgId, payload.reportId, approval.userId],
    );
    await syncTask(env, payload, { status: "completed", currentStep: "published", progressMessage: "Report published.", terminal: true });
    return { published: true };
  });
}

function safeErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message.slice(0, 500);
  return "Workflow failed.";
}


async function checkBillingEntitled(env: WorkflowEnv, orgId: string, tier: TenantTier): Promise<{ ok: boolean; reason?: string }> {
  try {
    return await withTenant(env, tier, orgId, async (tx) => {
      const row = await ensureBillingRow(tx, orgId);
      if (row.plan !== "free" && !isActiveSubscription(row.subscription_status)) {
        return { ok: false, reason: "The company's subscription is not active." };
      }
      if (String(row.subscription_status) === "canceled") {
        return { ok: false, reason: "The company's subscription was canceled." };
      }
      return { ok: true };
    });
  } catch {
    return { ok: false, reason: "Billing entitlement could not be verified." };
  }
}
export class SalesReportWorkflow extends WorkflowEntrypoint<WorkflowEnv, SalesReportParams> {
  async run(event: WorkflowEvent<SalesReportParams>, step: WorkflowStep): Promise<SalesReportWorkflowResult> {
    const parsed = salesReportParamsSchema.safeParse(event.payload);
    if (!parsed.success) {
      throw new NonRetryableError(`INVALID_WORKFLOW_PAYLOAD: ${parsed.error.issues.length} issue(s)`);
    }
    const payload = parsed.data;
    // Tenant envelope must be internally consistent. Never trust caller-supplied org/user outside verified start.
    if (payload.userId !== payload.requestedByUserId) throw new NonRetryableError("TENANT_ENVELOPE_MISMATCH");

    try {
      await step.do(STEP_NAMES.verifyStarterMembership, RETRY_CONFIG, async () => {
        const member = await checkStarterMember(this.env, payload.orgId, payload.requestedByUserId);
        await recordStep(this.env, payload, STEP_NAMES.verifyStarterMembership, "running");
        return { member };
      });

      // `step.do` result drives control flow; re-read membership again in consequential steps.
      const membership = await step.do<{ member: boolean }>("read starter membership", RETRY_CONFIG, async () => ({
        member: await checkStarterMember(this.env, payload.orgId, payload.requestedByUserId),
      }));
      if (!membership.member) {
        await step.do<{ refused: boolean }>(STEP_NAMES.recordRefusal, async () => {
          await markRefused(this.env, payload, "The user who started this run is no longer a member of this company.");
          return { refused: true };
        });
        return { published: false, refused: true, reason: "starter-not-member", runId: payload.runId, orgId: payload.orgId, year: payload.year };
      }

      const billing = await step.do<{ ok: boolean; reason?: string }>("check billing entitlement", RETRY_CONFIG, async () => {
        return checkBillingEntitled(this.env, payload.orgId, payload.tenantTier);
      });
      if (!billing.ok) {
        await step.do<{ refused: boolean }>("record billing refusal", async () => {
          await markRefused(this.env, payload, billing.reason ?? "The company's subscription is not active.");
          return { refused: true };
        });
        return { published: false, refused: true, reason: "billing-not-entitled", runId: payload.runId, orgId: payload.orgId, year: payload.year };
      }

      const pages: Array<{ rows: OrderLine[]; hasMore: boolean }> = [];
      let page = 1;
      // Deterministic step names, stable ordering, no state outside step outputs.
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const pageResult = await step.do<OrderLinePage>(`${STEP_NAMES.readOrderPagePrefix} ${page}`, RETRY_CONFIG, async () => {
          await recordStep(this.env, payload, `${STEP_NAMES.readOrderPagePrefix} ${page}`, "running");
          return withTenant(this.env, payload.tenantTier, payload.orgId, async (tx) =>
            readOrdersPage(tx, payload.orgId, payload.year, page, payload.pageSize),
          );
        });
        pages.push(pageResult);
        if (!pageResult.hasMore) break;
        page += 1;
      }

      const allLines = pages.flatMap((p) => p.rows);

      // Mid-run entitlement boundary: do not continue protected work for canceled/non-entitled companies.
      const billingMid = await step.do<{ ok: boolean; reason?: string }>("check billing entitlement before summary", RETRY_CONFIG, async () => {
        return checkBillingEntitled(this.env, payload.orgId, payload.tenantTier);
      });
      if (!billingMid.ok) {
        await step.do<{ refused: boolean }>("record billing refusal mid-run", async () => {
          await markRefused(this.env, payload, billingMid.reason ?? "The company's subscription is not active.");
          return { refused: true };
        });
        return { published: false, refused: true, reason: "billing-not-entitled", runId: payload.runId, orgId: payload.orgId, year: payload.year };
      }

      const summary = await step.do<SalesSummary>(STEP_NAMES.computeSummaries, async () => computeSalesSummary(payload.year, allLines));

      // Step 14: if report covers more than one year of orders, require user confirmation.
      const yearCountRes = await withTenant(this.env, payload.tenantTier, payload.orgId, async (tx) =>
        tx.query("SELECT COUNT(DISTINCT EXTRACT(YEAR FROM o.order_date)::int)::int AS year_count FROM orders o WHERE o.org_id = $1", [payload.orgId]),
      );
      const yearCount = Number((yearCountRes.rows[0] as { year_count?: number } | undefined)?.year_count ?? 0);
      if (yearCount > 1) {
        await step.do<{ waiting: boolean }>("mark input required", RETRY_CONFIG, async () => {
          await withTenant(this.env, payload.tenantTier, payload.orgId, async (tx) => {
            await tx.query(
              `UPDATE mcp_tasks SET status='input_required', current_step='input_required', progress_message=$3,
                      input_request_id=$4, input_request=$5::jsonb, updated_at=now()
               WHERE org_id=$1 AND workflow_instance_id=$2`,
              [payload.orgId, payload.runId, `This company has sales data across ${yearCount} years. Confirm to proceed with ${payload.year} report.`,
               `confirm-${payload.runId}`,
               JSON.stringify({ [`confirm-${payload.runId}`]: { type: "elicitation", mode: "form", message: `This company has sales data across ${yearCount} years. Proceed with generating and publishing the ${payload.year} report?`, requestedSchema: { type: "object", properties: { approved: { type: "boolean", title: "Proceed with report" }, note: { type: "string", title: "Note" } }, required: ["approved"] } } })],
            );
          });
          await recordStep(this.env, payload, "input_required", "running");
          return { waiting: true };
        });
        const confirmEvent = await step.waitForEvent<{ orgId: string; userId: string; approved: boolean; note?: string }>("wait for report confirmation", { type: REPORT_CONFIRMATION_EVENT_TYPE, timeout: payload.approvalTimeout });
        const confirm = confirmEvent.payload;
        if (confirm.orgId !== payload.orgId) throw new NonRetryableError("CONFIRMATION_TENANT_MISMATCH");
        // verify same user and still member
        const sameUser = confirm.userId === payload.requestedByUserId;
        const stillMember = sameUser ? await checkStarterMember(this.env, payload.orgId, payload.requestedByUserId) : false;
        if (!sameUser || !stillMember) {
          await step.do("cancel after confirmation auth failure", async () => {
            await markRefused(this.env, payload, !sameUser ? "Confirmation came from a different user." : "The user who started this run is no longer a member of this company.");
            await withTenant(this.env, payload.tenantTier, payload.orgId, async (tx) => {
              await tx.query(`UPDATE mcp_tasks SET status='cancelled', current_step='cancelled', progress_message=$3, completed_at=now(), updated_at=now() WHERE org_id=$1 AND workflow_instance_id=$2`, [payload.orgId, payload.runId, "Cancelled: user removed or unauthorized confirmation."]);
            });
            return { cancelled: true };
          });
          return { published: false, refused: true, reason: "confirmation-unauthorized", runId: payload.runId, orgId: payload.orgId, year: payload.year, summary };
        }
        if (!confirm.approved) {
          await step.do("cancel after confirmation denial", async () => {
            await markRefused(this.env, payload, "User declined to proceed with multi-year report.");
            await withTenant(this.env, payload.tenantTier, payload.orgId, async (tx) => {
              await tx.query(`UPDATE mcp_tasks SET status='cancelled', current_step='cancelled', progress_message=$3, completed_at=now(), updated_at=now() WHERE org_id=$1 AND workflow_instance_id=$2`, [payload.orgId, payload.runId, "Cancelled by user at confirmation."]);
            });
            return { cancelled: true };
          });
          return { published: false, refused: true, reason: "confirmation-declined", runId: payload.runId, orgId: payload.orgId, year: payload.year, summary };
        }
        await step.do("resume after confirmation", RETRY_CONFIG, async () => {
          await withTenant(this.env, payload.tenantTier, payload.orgId, async (tx) => {
            await tx.query(`UPDATE mcp_tasks SET status='working', current_step='resumed', progress_message=$3, input_request=NULL, input_request_id=NULL, updated_at=now() WHERE org_id=$1 AND workflow_instance_id=$2`, [payload.orgId, payload.runId, "Confirmation received; resuming."]);
          });
          return { resumed: true };
        });
      }

      await step.do<{ saved: boolean }>(STEP_NAMES.saveDraftReport, RETRY_CONFIG, async () => {
        await saveDraftReport(this.env, payload, summary);
        return { saved: true };
      });

      await step.sleep(STEP_NAMES.settleBeforeApproval, "10 seconds");

      await step.do<{ waiting: boolean }>("mark awaiting approval", async () => {
        await recordStep(this.env, payload, STEP_NAMES.waitForManagerApproval, "awaiting_approval");
        return { waiting: true };
      });

      const approvalEvent = await step.waitForEvent<ApprovalEvent>(STEP_NAMES.waitForManagerApproval, {
        type: APPROVAL_EVENT_TYPE,
        timeout: payload.approvalTimeout,
      });

      if (approvalEvent.type !== APPROVAL_EVENT_TYPE) throw new NonRetryableError("UNEXPECTED_APPROVAL_EVENT");
      const approvalParsed = approvalEventSchema.safeParse(approvalEvent.payload);
      if (!approvalParsed.success) throw new NonRetryableError("INVALID_APPROVAL_EVENT");
      const approval = approvalParsed.data;
      if (approval.orgId !== payload.orgId) throw new NonRetryableError("APPROVAL_TENANT_MISMATCH");

      await step.do<{ checked: boolean; approverRole: string | null; starterMember: boolean }>(STEP_NAMES.recheckPublishAuthority, RETRY_CONFIG, async () => ({
        checked: true,
        approverRole: await getMemberRole((this.env as any).__authDb ?? (await import('./auth')).getAuthDb(this.env as any), payload.orgId, approval.userId),
        starterMember: await checkStarterMember(this.env, payload.orgId, payload.requestedByUserId),
      }));

      const publishResult = await step.do<PublishResult>(STEP_NAMES.publish, RETRY_CONFIG, async () => publishReport(this.env, payload, approval));
      if (publishResult.refused) {
        return { published: false, refused: true, reason: publishResult.reason, runId: payload.runId, orgId: payload.orgId, year: payload.year, summary };
      }
      return { published: publishResult.published, runId: payload.runId, orgId: payload.orgId, year: payload.year, summary };
    } catch (error) {
      // Never swallow. Record a small safe error then rethrow for Cloudflare retry/failure semantics.
      try {
        await step.do<{ recorded: boolean }>(STEP_NAMES.recordFailure, async () => {
          await markFailed(this.env, payload, safeErrorMessage(error));
          return { recorded: true };
        });
      } catch {
        // If recording failure fails, preserve original error for runtime; no secret logging here.
      }
      throw error;
    }
  }
}
