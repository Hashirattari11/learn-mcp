import { z } from "zod";
import { untrustedDataBlock } from "./security";
import { forTenant, getTenantClient, type DbEnv, type Queryable } from "./db/pg-client";
import { isAdmin, tenantObjectName, type TenantContext } from "./tenant";
import type { CompanyUsageResult } from "./durable-objects";

export type PlanName = "free" | "pro" | "team";
export type SubscriptionStatus = "inactive" | "active" | "trialing" | "past_due" | "canceled" | "unpaid" | "incomplete" | "incomplete_expired";

export interface PlanDef {
  name: PlanName;
  label: string;
  monthlyPriceUsd: number; // test-mode estimate / display only
  monthlyCallLimit: number;
  features: string[];
}

export const PLANS: Record<PlanName, PlanDef> = {
  free: { name: "free", label: "Free", monthlyPriceUsd: 0, monthlyCallLimit: 200, features: ["Core sales MCP tools", "Dashboard/widgets", "get_my_plan", "Community/test usage"] },
  pro: { name: "pro", label: "Pro", monthlyPriceUsd: 29, monthlyCallLimit: 5000, features: ["Everything in Free", "Higher monthly usage", "Imports/reports/workflows for normal team use"] },
  team: { name: "team", label: "Team", monthlyPriceUsd: 99, monthlyCallLimit: 25000, features: ["Everything in Pro", "Highest monthly usage", "Best for active teams"] },
};

export const PLAN_ORDER: PlanName[] = ["free", "pro", "team"];

export interface CompanyBillingRow {
  org_id: string;
  plan: PlanName;
  subscription_status: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  stripe_price_id: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  monthly_call_limit: number;
  cancel_at_period_end: boolean;
  updated_at: string;
}

export function planFromName(name: string | null | undefined): PlanName {
  if (name === "pro" || name === "team" || name === "free") return name;
  return "free";
}

export function planDef(plan: PlanName): PlanDef { return PLANS[plan]; }

export function limitForPlan(plan: PlanName): number { return PLANS[plan].monthlyCallLimit; }

export function isActiveSubscription(status: string | null | undefined): boolean {
  return status === "active" || status === "trialing";
}

export function effectivePlan(row: CompanyBillingRow | null): PlanName {
  if (!row) return "free";
  const p = planFromName(row.plan);
  if (p === "free") return "free";
  // Paid plan requires active/trialing subscription; canceled/unpaid/etc falls back to free.
  if (isActiveSubscription(row.subscription_status)) return p;
  // If cancel_at_period_end and still within period and active-ish, handled by status; otherwise free.
  return "free";
}

export function periodKeyNow(now = new Date()): string { return now.toISOString().slice(0, 7); }
export function periodResetIso(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0)).toISOString();
}

export async function ensureBillingRow(tx: Queryable, orgId: string): Promise<CompanyBillingRow> {
  await tx.query(
    `INSERT INTO company_billing (org_id, plan, subscription_status, monthly_call_limit)
     VALUES ($1,'free','inactive',$2)
     ON CONFLICT (org_id) DO NOTHING`,
    [orgId, PLANS.free.monthlyCallLimit],
  );
  const r = await tx.query(`SELECT * FROM company_billing WHERE org_id=$1`, [orgId]);
  return r.rows[0] as unknown as CompanyBillingRow;
}

export async function getBillingRow(tx: Queryable, orgId: string): Promise<CompanyBillingRow> {
  return ensureBillingRow(tx, orgId);
}

export async function withTenantTx<T>(env: DbEnv, ctx: TenantContext, fn: (tx: Queryable) => Promise<T>): Promise<T> {
  const client = await getTenantClient(env, ctx.tier);
  return forTenant(client, ctx.orgId, fn);
}

export function companyUsageStub(env: DbEnv, orgId: string) {
  if (!env.COMPANY_USAGE) return null;
  const id = env.COMPANY_USAGE.idFromName(`org:${orgId}`);
  return env.COMPANY_USAGE.get(id);
}

export type BillingGateResult = {
  allowed: boolean;
  plan: PlanName;
  status: string;
  limit: number;
  used: number;
  remaining: number;
  periodKey: string;
  resetAt: string;
  upgradeUrl?: string;
  message?: string;
};

function baseUrl(env: DbEnv): string {
  const u = (env as any).PUBLIC_BASE_URL || (env as any).BETTER_AUTH_URL || "";
  return String(u).replace(/\/$/, "");
}

export function upgradeUrlFor(env: DbEnv, plan?: PlanName): string {
  // Plain link fallback. Real checkout is created server-side by upgrade_plan tool.
  const b = baseUrl(env);
  const p = plan ? `?plan=${encodeURIComponent(plan)}` : "";
  return b ? `${b}/billing/upgrade${p}` : `/billing/upgrade${p}`;
}

export async function checkAndCountToolCall(env: DbEnv, ctx: TenantContext, toolName: string): Promise<BillingGateResult> {
  const row = await withTenantTx(env, ctx, (tx) => getBillingRow(tx, ctx.orgId));
  const plan = effectivePlan(row);
  const def = planDef(plan);
  const limit = row.monthly_call_limit > 0 ? row.monthly_call_limit : def.monthlyCallLimit;
  const status = row.subscription_status || "inactive";
  const stub = companyUsageStub(env, ctx.orgId);
  const nowIso = new Date().toISOString();
  let usage: CompanyUsageResult;
  if (!stub) {
    // test fallback: allow but report unknown usage
    usage = { allowed: true, count: 0, limit, remaining: limit, periodKey: periodKeyNow(), resetAt: periodResetIso() };
  } else {
    usage = await stub.checkAndConsume({ orgId: ctx.orgId, limit, nowIso });
  }

  // Recovery tools remain callable so the user can see status / get upgrade link.
  const recoveryTools = new Set(["get_my_plan", "upgrade_plan"]);
  const blocked = !usage.allowed && !recoveryTools.has(toolName);

  return {
    allowed: !blocked,
    plan,
    status,
    limit,
    used: usage.count,
    remaining: usage.remaining,
    periodKey: usage.periodKey,
    resetAt: usage.resetAt,
    upgradeUrl: upgradeUrlFor(env, plan === "team" ? "team" : "pro"),
    message: blocked
      ? `Monthly plan limit reached for ${def.label} (${usage.count}/${limit} tool calls used in ${usage.periodKey}). Usage resets at ${usage.resetAt}. Upgrade your plan to continue: ${upgradeUrlFor(env, plan === "team" ? "team" : "pro")}`
      : undefined,
  };
}

export function billingBlockedResult(gate: BillingGateResult) {
  return {
    content: [{ type: "text" as const, text: gate.message || "Plan limit reached." }],
    structuredContent: {
      error: "plan_limit_reached",
      plan: gate.plan,
      status: gate.status,
      used: gate.used,
      limit: gate.limit,
      remaining: gate.remaining,
      periodKey: gate.periodKey,
      resetAt: gate.resetAt,
      upgradeUrl: gate.upgradeUrl,
    },
    isError: true,
  };
}


export type BillingDbEnv = DbEnv & { DB?: D1Database; STRIPE_SECRET_KEY?: string; STRIPE_WEBHOOK_SECRET?: string; STRIPE_PRICE_PRO?: string; STRIPE_PRICE_TEAM?: string; PUBLIC_BASE_URL?: string; BETTER_AUTH_URL?: string };

export async function getPlanUsage(env: BillingDbEnv, ctx: TenantContext): Promise<BillingGateResult & { features: string[]; label: string; priceUsd: number; canUpgrade: boolean; }> {
  const row = await withTenantTx(env, ctx, (tx) => getBillingRow(tx, ctx.orgId));
  const plan = effectivePlan(row);
  const def = planDef(plan);
  const limit = row.monthly_call_limit > 0 ? row.monthly_call_limit : def.monthlyCallLimit;
  const stub = companyUsageStub(env, ctx.orgId);
  const nowIso = new Date().toISOString();
  const usage = stub ? await stub.getUsage({ orgId: ctx.orgId, limit, nowIso }) : { allowed: true, count: 0, limit, remaining: limit, periodKey: periodKeyNow(), resetAt: periodResetIso() };
  return {
    allowed: usage.count < limit,
    plan,
    status: row.subscription_status || "inactive",
    limit,
    used: usage.count,
    remaining: usage.remaining,
    periodKey: usage.periodKey,
    resetAt: usage.resetAt,
    upgradeUrl: upgradeUrlFor(env, plan === "team" ? "team" : "pro"),
    features: def.features,
    label: def.label,
    priceUsd: def.monthlyPriceUsd,
    canUpgrade: plan !== "team" && isAdmin(ctx),
  };
}

export async function recordCheckoutSession(env: BillingDbEnv, ctx: TenantContext, input: { sessionId: string; plan: PlanName; stripeCustomerId?: string | null }): Promise<void> {
  await withTenantTx(env, ctx, async (tx) => {
    await ensureBillingRow(tx, ctx.orgId);
    await tx.query(
      `INSERT INTO billing_checkout_sessions (session_id, org_id, created_by_user_id, plan, status, stripe_customer_id)
       VALUES ($1,$2,$3,$4,'created',$5)
       ON CONFLICT (session_id) DO NOTHING`,
      [input.sessionId, ctx.orgId, ctx.userId, input.plan, input.stripeCustomerId ?? null],
    );
    await tx.query(
      `INSERT INTO billing_audit (org_id, actor_user_id, action, details) VALUES ($1,$2,$3,$4::jsonb)`,
      [ctx.orgId, ctx.userId, "checkout_session_created", JSON.stringify({ sessionId: input.sessionId, plan: input.plan })],
    );
  });
}

export async function getCheckoutSessionById(env: BillingDbEnv, sessionId: string): Promise<{ session_id: string; org_id: string; plan: PlanName; status: string } | null> {
  // Narrow lookup by session ID (no tenant context from webhook). Server-only.
  const client = await getTenantClient(env, "shared");
  const r = await client.query(`SELECT session_id, org_id, plan, status FROM billing_checkout_sessions WHERE session_id=$1 LIMIT 1`, [sessionId]);
  return (r.rows[0] as any) ?? null;
}

export async function markStripeEventProcessed(env: BillingDbEnv, event: { id: string; type: string; orgId?: string | null; objectId?: string | null; created?: number | null; note?: string | null }): Promise<boolean> {
  const client = await getTenantClient(env, "shared");
  const r = await client.query(
    `INSERT INTO stripe_events (event_id, event_type, org_id, stripe_object_id, stripe_created, status, note)
     VALUES ($1,$2,$3,$4,$5,'processed',$6)
     ON CONFLICT (event_id) DO NOTHING
     RETURNING event_id`,
    [event.id, event.type, event.orgId ?? null, event.objectId ?? null, event.created ?? null, event.note ?? null],
  );
  return (r.rows.length ?? 0) > 0;
}

export async function isStripeEventProcessed(env: BillingDbEnv, eventId: string): Promise<boolean> {
  const client = await getTenantClient(env, "shared");
  const r = await client.query(`SELECT event_id FROM stripe_events WHERE event_id=$1 LIMIT 1`, [eventId]);
  return (r.rows.length ?? 0) > 0;
}

export async function getStripeEventCreated(env: BillingDbEnv, orgId: string): Promise<number | null> {
  // get latest processed subscription-related event timestamp for org
  const client = await getTenantClient(env, "shared");
  const r = await client.query(
    `SELECT MAX(stripe_created) AS max_created FROM stripe_events WHERE org_id=$1 AND status='processed' AND event_type LIKE 'customer.subscription.%'`,
    [orgId],
  );
  const v = (r.rows[0] as any)?.max_created;
  return typeof v === "number" ? v : (v ? Number(v) : null);
}

export async function applySubscriptionState(env: BillingDbEnv, input: {
  orgId: string; plan: PlanName; subscriptionStatus: string; stripeCustomerId?: string | null; stripeSubscriptionId?: string | null; stripePriceId?: string | null;
  currentPeriodStart?: string | null; currentPeriodEnd?: string | null; cancelAtPeriodEnd?: boolean; eventId: string; eventType: string; eventCreated?: number | null;
}): Promise<{ applied: boolean; reason?: string }> {
  // Record event first (dedupe). If duplicate, no-op.
  const first = await markStripeEventProcessed(env, { id: input.eventId, type: input.eventType, orgId: input.orgId, objectId: input.stripeSubscriptionId ?? input.stripeCustomerId ?? null, created: input.eventCreated ?? null });
  if (!first) return { applied: false, reason: "duplicate_event" };

  // Ignore out-of-order older billing-state events for same org (checkout + subscription).
  if (input.eventCreated && (input.eventType.startsWith("customer.subscription.") || input.eventType === "checkout.session.completed")) {
    const client = await getTenantClient(env, "shared");
    const r = await client.query(
      `SELECT MAX(stripe_created) AS max_created FROM stripe_events
       WHERE org_id=$1 AND status='processed' AND event_id <> $2
         AND (event_type LIKE 'customer.subscription.%' OR event_type = 'checkout.session.completed')`,
      [input.orgId, input.eventId]
    );
    const maxCreated = (r.rows[0] as any)?.max_created;
    const maxN = typeof maxCreated === "number" ? maxCreated : (maxCreated ? Number(maxCreated) : null);
    if (maxN !== null && input.eventCreated < maxN) {
      await client.query(`UPDATE stripe_events SET status='ignored_old', note='older_than_newer_billing_state' WHERE event_id=$1`, [input.eventId]);
      return { applied: false, reason: "stale_event" };
    }
  }

  const client = await getTenantClient(env, "shared");
  await forTenant(client, input.orgId, async (tx) => {
    await ensureBillingRow(tx, input.orgId);
    const limit = limitForPlan(input.plan);
    await tx.query(
      `UPDATE company_billing SET
         plan=$2, subscription_status=$3, stripe_customer_id=COALESCE($4, stripe_customer_id),
         stripe_subscription_id=COALESCE($5, stripe_subscription_id), stripe_price_id=COALESCE($6, stripe_price_id),
         current_period_start=COALESCE($7::timestamptz, current_period_start),
         current_period_end=COALESCE($8::timestamptz, current_period_end),
         cancel_at_period_end=$9,
         monthly_call_limit=$10,
         updated_at=now()
       WHERE org_id=$1`,
      [input.orgId, input.plan, input.subscriptionStatus, input.stripeCustomerId ?? null, input.stripeSubscriptionId ?? null, input.stripePriceId ?? null, input.currentPeriodStart ?? null, input.currentPeriodEnd ?? null, input.cancelAtPeriodEnd ?? false, limit]
    );
    await tx.query(
      `INSERT INTO billing_audit (org_id, actor_user_id, action, details) VALUES ($1,NULL,$2,$3::jsonb)`,
      [input.orgId, "stripe_subscription_applied", JSON.stringify({ eventId: input.eventId, eventType: input.eventType, plan: input.plan, subscriptionStatus: input.subscriptionStatus })],
    );
  });
  return { applied: true };
}

export async function markCheckoutSessionStatus(env: BillingDbEnv, sessionId: string, status: string, stripeCustomerId?: string | null, stripeSubscriptionId?: string | null): Promise<void> {
  const session = await getCheckoutSessionById(env, sessionId);
  if (!session) return;
  const client = await getTenantClient(env, "shared");
  await forTenant(client, session.org_id, async (tx) => {
    await tx.query(
      `UPDATE billing_checkout_sessions SET status=$2, stripe_customer_id=COALESCE($3,stripe_customer_id), stripe_subscription_id=COALESCE($4,stripe_subscription_id), updated_at=now() WHERE session_id=$1`,
      [sessionId, status, stripeCustomerId ?? null, stripeSubscriptionId ?? null]
    );
  });
}

export async function stripeApi(env: BillingDbEnv, path: string, method: string, body?: URLSearchParams): Promise<any> {
  const key = env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_NOT_CONFIGURED");
  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
    body: body?.toString(),
  });
  const text = await res.text();
  let json: any = null; try { json = JSON.parse(text); } catch {}
  if (!res.ok) {
    const msg = json?.error?.message || `Stripe API error (${res.status})`;
    throw new Error(msg);
  }
  return json;
}

export async function createUpgradeCheckoutSession(env: BillingDbEnv, ctx: TenantContext, plan: "pro" | "team"): Promise<{ url: string; sessionId: string }> {
  const priceId = plan === "pro" ? env.STRIPE_PRICE_PRO : env.STRIPE_PRICE_TEAM;
  if (!priceId) throw new Error("STRIPE_PRICE_NOT_CONFIGURED");
  if (!isAdmin(ctx)) throw new Error("FORBIDDEN_UPGRADE");
  const base = baseUrl(env) || "http://localhost:8787";
  const params = new URLSearchParams();
  params.set("mode", "subscription");
  params.set("success_url", `${base}/billing/success?session_id={CHECKOUT_SESSION_ID}`);
  params.set("cancel_url", `${base}/billing/cancel`);
  params.set("line_items[0][price]", priceId);
  params.set("line_items[0][quantity]", "1");
  params.set("client_reference_id", ctx.orgId);
  params.set("metadata[orgId]", ctx.orgId);
  params.set("metadata[plan]", plan);
  params.set("metadata[createdByUserId]", ctx.userId);
  params.set("subscription_data[metadata][orgId]", ctx.orgId);
  params.set("subscription_data[metadata][plan]", plan);
  // Also include org in payment_intent? not needed for subscription.
  const session = await stripeApi(env, "/checkout/sessions", "POST", params);
  const sessionId = String(session.id);
  const url = String(session.url);
  if (!sessionId || !url) throw new Error("STRIPE_SESSION_INVALID");
  await recordCheckoutSession(env, ctx, { sessionId, plan, stripeCustomerId: session.customer ?? null });
  return { url, sessionId };
}

// Stripe webhook signature verification (v1)
function hex(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return [...arr].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function verifyStripeSignature(payload: string, header: string | null, secret: string, toleranceSec = 300): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!header) return { ok: false, reason: "missing_signature" };
  const parts = header.split(",").map((p) => p.trim());
  const tPart = parts.find((p) => p.startsWith("t="));
  const v1Parts = parts.filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!tPart || v1Parts.length === 0) return { ok: false, reason: "malformed_signature" };
  const t = Number(tPart.slice(2));
  if (!Number.isFinite(t)) return { ok: false, reason: "bad_timestamp" };
  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - t) > toleranceSec) return { ok: false, reason: "timestamp_out_of_tolerance" };
  const signed = `${t}.${payload}`;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = hex(await crypto.subtle.sign("HMAC", key, enc.encode(signed)));
  const match = v1Parts.some((v) => timingSafeEq(sig, v));
  return match ? { ok: true } : { ok: false, reason: "signature_mismatch" };
}
function timingSafeEq(a: string, b: string): boolean {
  if (a.length !== b.length) return false; let o = 0; for (let i=0;i<a.length;i++) o |= a.charCodeAt(i)^b.charCodeAt(i); return o===0;
}

export type StripeWebhookOutcome = { ok: boolean; status: number; message: string; applied?: boolean; reason?: string };

export async function handleStripeWebhook(env: BillingDbEnv, request: Request): Promise<StripeWebhookOutcome> {
  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return { ok: false, status: 500, message: "Webhook not configured" };
  const payload = await request.text();
  const sig = request.headers.get("stripe-signature");
  const verified = await verifyStripeSignature(payload, sig, secret);
  if (!verified.ok) return { ok: false, status: 400, message: `Invalid signature: ${verified.reason}` };

  let event: any;
  try { event = JSON.parse(payload); } catch { return { ok: false, status: 400, message: "Invalid JSON" }; }
  const eventId = String(event?.id || "");
  const eventType = String(event?.type || "");
  const eventCreated = typeof event?.created === "number" ? event.created : null;
  if (!eventId || !eventType) return { ok: false, status: 400, message: "Invalid event" };

  // Idempotency fast path
  if (await isStripeEventProcessed(env, eventId)) {
    return { ok: true, status: 200, message: "Duplicate event ignored", applied: false, reason: "duplicate_event" };
  }

  const obj = event?.data?.object ?? {};
  // Determine session/subscription references.
  if (eventType === "checkout.session.completed") {
    const sessionId = String(obj.id || "");
    const rec = await getCheckoutSessionById(env, sessionId);
    if (!rec) {
      await markStripeEventProcessed(env, { id: eventId, type: eventType, orgId: null, objectId: sessionId, created: eventCreated, note: "unknown_session" });
      return { ok: true, status: 200, message: "Unknown checkout session ignored", applied: false, reason: "unknown_session" };
    }
    // Use stored session plan/org (never trust metadata over stored record).
    const usePlan = rec.plan;
    const subStatus = "active";
    const result = await applySubscriptionState(env, {
      orgId: rec.org_id, plan: usePlan, subscriptionStatus: subStatus,
      stripeCustomerId: obj.customer ?? null, stripeSubscriptionId: obj.subscription ?? null, stripePriceId: null,
      currentPeriodStart: null, currentPeriodEnd: null, cancelAtPeriodEnd: false,
      eventId, eventType, eventCreated,
    });
    if (result.applied) {
      await markCheckoutSessionStatus(env, sessionId, "completed", obj.customer ?? null, obj.subscription ?? null);
    }
    return { ok: true, status: 200, message: result.applied ? "Checkout processed" : "Checkout event ignored", applied: result.applied, reason: result.reason };
  }

  if (eventType.startsWith("customer.subscription.")) {
    const subscriptionId = String(obj.id || "");
    const customerId = obj.customer ?? null;
    // Find org by stored checkout session mapping (subscription id), not metadata.
    const client = await getTenantClient(env, "shared");
    let rec: any = null;
    if (subscriptionId) {
      const r = await client.query(`SELECT session_id, org_id, plan FROM billing_checkout_sessions WHERE stripe_subscription_id=$1 ORDER BY updated_at DESC LIMIT 1`, [subscriptionId]);
      rec = r.rows[0] ?? null;
    }
    if (!rec && customerId) {
      const r = await client.query(`SELECT session_id, org_id, plan FROM billing_checkout_sessions WHERE stripe_customer_id=$1 ORDER BY updated_at DESC LIMIT 1`, [customerId]);
      rec = r.rows[0] ?? null;
    }
    if (!rec) {
      await markStripeEventProcessed(env, { id: eventId, type: eventType, orgId: null, objectId: subscriptionId || String(customerId||""), created: eventCreated, note: "unknown_subscription" });
      return { ok: true, status: 200, message: "Unknown subscription ignored", applied: false, reason: "unknown_subscription" };
    }
    const status = String(obj.status || "inactive");
    const priceId = obj?.items?.data?.[0]?.price?.id ?? null;
    // Resolve plan from price id if configured, else stored session plan.
    let plan: PlanName = rec.plan;
    if (priceId && env.STRIPE_PRICE_PRO && priceId === env.STRIPE_PRICE_PRO) plan = "pro";
    if (priceId && env.STRIPE_PRICE_TEAM && priceId === env.STRIPE_PRICE_TEAM) plan = "team";
    const periodStart = obj?.current_period_start ? new Date(Number(obj.current_period_start) * 1000).toISOString() : null;
    const periodEnd = obj?.current_period_end ? new Date(Number(obj.current_period_end) * 1000).toISOString() : null;
    const cancelAtPeriodEnd = Boolean(obj?.cancel_at_period_end);
    const result = await applySubscriptionState(env, {
      orgId: rec.org_id, plan, subscriptionStatus: status,
      stripeCustomerId: customerId, stripeSubscriptionId: subscriptionId, stripePriceId: priceId,
      currentPeriodStart: periodStart, currentPeriodEnd: periodEnd, cancelAtPeriodEnd,
      eventId, eventType, eventCreated,
    });
    return { ok: true, status: 200, message: "Subscription processed", applied: result.applied, reason: result.reason };
  }

  // Ignore other events but record dedupe.
  await markStripeEventProcessed(env, { id: eventId, type: eventType, orgId: null, objectId: String(obj?.id || ""), created: eventCreated, note: "ignored_unhandled_type" });
  return { ok: true, status: 200, message: "Event ignored", applied: false, reason: "unhandled_type" };
}
