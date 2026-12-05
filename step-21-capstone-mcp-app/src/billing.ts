import { forTenant, getTenantClient, type DbEnv, type Queryable } from "./db/pg-client";
import { isAdmin, type TenantContext } from "./tenant";
import type { CompanyUsageResult } from "./durable-objects";

// Monthly subscription plans only. Stripe is the source of truth for status;
// the database mirrors it from verified webhook events.
export type PlanName = "free" | "starter" | "growth" | "business";
export type PaidPlanName = "starter" | "growth" | "business";
export type SubscriptionStatus =
  | "inactive" | "active" | "trialing" | "past_due" | "canceled" | "unpaid"
  | "incomplete" | "incomplete_expired" | "paused";

export interface PlanDef {
  name: PlanName;
  label: string;
  monthlyPriceUsd: number;
  monthlyCallLimit: number;
  features: string[];
}

export const PLANS: Record<PlanName, PlanDef> = {
  free: {
    name: "free",
    label: "Free Beta",
    monthlyPriceUsd: 0,
    monthlyCallLimit: 200,
    features: ["Inventory workspace", "MCP tools with monthly usage limit", "Community support"],
  },
  starter: {
    name: "starter",
    label: "Starter",
    monthlyPriceUsd: 19,
    monthlyCallLimit: 5_000,
    features: ["Everything in Free Beta", "Higher monthly MCP usage", "Email support"],
  },
  growth: {
    name: "growth",
    label: "Growth",
    monthlyPriceUsd: 49,
    monthlyCallLimit: 25_000,
    features: ["Everything in Starter", "Higher monthly MCP usage", "Priority support"],
  },
  business: {
    name: "business",
    label: "Business",
    monthlyPriceUsd: 99,
    monthlyCallLimit: 100_000,
    features: ["Everything in Growth", "Highest monthly MCP usage", "Priority support"],
  },
};

export const PLAN_ORDER: PlanName[] = ["free", "starter", "growth", "business"];
export const PAID_PLANS: PaidPlanName[] = ["starter", "growth", "business"];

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

export type BillingDbEnv = DbEnv & {
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_PRICE_STARTER?: string;
  STRIPE_PRICE_GROWTH?: string;
  STRIPE_PRICE_BUSINESS?: string;
  PUBLIC_BASE_URL?: string;
  BETTER_AUTH_URL?: string;
};

export function planFromName(name: string | null | undefined): PlanName {
  if (name === "starter" || name === "growth" || name === "business" || name === "free") return name;
  return "free";
}

export function isPaidPlan(plan: string | null | undefined): plan is PaidPlanName {
  return plan === "starter" || plan === "growth" || plan === "business";
}

export function planDef(plan: PlanName): PlanDef { return PLANS[plan]; }
export function limitForPlan(plan: PlanName): number { return PLANS[plan].monthlyCallLimit; }

export function priceIdForPlan(env: BillingDbEnv, plan: PlanName): string | null {
  if (plan === "starter") return env.STRIPE_PRICE_STARTER || null;
  if (plan === "growth") return env.STRIPE_PRICE_GROWTH || null;
  if (plan === "business") return env.STRIPE_PRICE_BUSINESS || null;
  return null;
}

export function planForPriceId(env: BillingDbEnv, priceId: string | null | undefined): PlanName | null {
  if (!priceId) return null;
  if (env.STRIPE_PRICE_STARTER && priceId === env.STRIPE_PRICE_STARTER) return "starter";
  if (env.STRIPE_PRICE_GROWTH && priceId === env.STRIPE_PRICE_GROWTH) return "growth";
  if (env.STRIPE_PRICE_BUSINESS && priceId === env.STRIPE_PRICE_BUSINESS) return "business";
  return null;
}

export function isActiveSubscription(status: string | null | undefined): boolean {
  return status === "active" || status === "trialing";
}

// Paid access requires a paid plan AND an active/trialing subscription,
// itself mirrored from verified Stripe webhooks. A redirect alone never grants access.
export function effectivePlan(row: CompanyBillingRow | null): PlanName {
  if (!row) return "free";
  const p = planFromName(row.plan);
  if (p === "free") return "free";
  if (isActiveSubscription(row.subscription_status)) return p;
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
  const u = (env as BillingDbEnv).PUBLIC_BASE_URL || (env as BillingDbEnv).BETTER_AUTH_URL || "";
  return String(u).replace(/\/$/, "");
}

export function upgradeUrlFor(env: DbEnv, plan?: PlanName): string {
  const b = baseUrl(env);
  const p = plan && plan !== "free" ? `?plan=${encodeURIComponent(plan)}` : "";
  return b ? `${b}/app/billing${p}` : `/app/billing${p}`;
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
    usage = { allowed: true, count: 0, limit, remaining: limit, periodKey: periodKeyNow(), resetAt: periodResetIso() };
  } else {
    usage = await stub.checkAndConsume({ orgId: ctx.orgId, limit, nowIso });
  }

  // Recovery tools stay callable so a blocked user can still see status / upgrade.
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
    upgradeUrl: upgradeUrlFor(env, plan === "business" ? "business" : plan === "free" ? "starter" : "growth"),
    message: blocked
      ? `Monthly plan limit reached for ${def.label} (${usage.count}/${limit} tool calls used in ${usage.periodKey}). Usage resets at ${usage.resetAt}. Upgrade your plan to continue: ${upgradeUrlFor(env, "starter")}`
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

// ---------------------------------------------------------------------------
// Plan / usage summary
// ---------------------------------------------------------------------------

export async function getPlanUsage(env: BillingDbEnv, ctx: TenantContext): Promise<BillingGateResult & {
  features: string[]; label: string; priceUsd: number; canUpgrade: boolean;
  currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean;
}> {
  const row = await withTenantTx(env, ctx, (tx) => getBillingRow(tx, ctx.orgId));
  const plan = effectivePlan(row);
  const def = planDef(plan);
  const limit = row.monthly_call_limit > 0 ? row.monthly_call_limit : def.monthlyCallLimit;
  const stub = companyUsageStub(env, ctx.orgId);
  const nowIso = new Date().toISOString();
  const usage = stub
    ? await stub.getUsage({ orgId: ctx.orgId, limit, nowIso })
    : { allowed: true, count: 0, limit, remaining: limit, periodKey: periodKeyNow(), resetAt: periodResetIso() };
  return {
    allowed: usage.count < limit,
    plan,
    status: row.subscription_status || "inactive",
    limit,
    used: usage.count,
    remaining: usage.remaining,
    periodKey: usage.periodKey,
    resetAt: usage.resetAt,
    upgradeUrl: upgradeUrlFor(env, plan === "business" ? "business" : plan === "free" ? "starter" : "growth"),
    features: def.features,
    label: def.label,
    priceUsd: def.monthlyPriceUsd,
    canUpgrade: plan !== "business" && isAdmin(ctx),
    currentPeriodEnd: row.current_period_end,
    cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
  };
}

export async function getBillingPageData(env: BillingDbEnv, ctx: TenantContext) {
  const row = await withTenantTx(env, ctx, (tx) => getBillingRow(tx, ctx.orgId));
  const plan = effectivePlan(row);
  const def = planDef(plan);
  return {
    plan,
    label: def.label,
    priceUsd: def.monthlyPriceUsd,
    subscriptionStatus: row.subscription_status || "inactive",
    currentPeriodStart: row.current_period_start,
    currentPeriodEnd: row.current_period_end,
    cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
    monthlyCallLimit: row.monthly_call_limit,
    hasStripeCustomer: Boolean(row.stripe_customer_id),
    stripeConfigured: Boolean(env.STRIPE_SECRET_KEY),
    plans: PLAN_ORDER.map((p) => ({
      plan: p,
      label: PLANS[p].label,
      priceUsd: PLANS[p].monthlyPriceUsd,
      monthlyCallLimit: PLANS[p].monthlyCallLimit,
      features: PLANS[p].features,
      checkoutAvailable: isPaidPlan(p) && Boolean(env.STRIPE_SECRET_KEY) && Boolean(priceIdForPlan(env, p)),
    })),
    canManage: isAdmin(ctx),
    role: ctx.role,
  };
}

// ---------------------------------------------------------------------------
// Stripe API
// ---------------------------------------------------------------------------

export async function stripeApi(env: BillingDbEnv, path: string, method: string, body?: URLSearchParams): Promise<any> {
  const key = env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_NOT_CONFIGURED");
  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
    body: body?.toString(),
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  if (!res.ok) {
    const msg = json?.error?.message || `Stripe API error (${res.status})`;
    throw new Error(msg);
  }
  return json;
}

export async function createUpgradeCheckoutSession(env: BillingDbEnv, ctx: TenantContext, plan: PaidPlanName): Promise<{ url: string; sessionId: string }> {
  if (!isAdmin(ctx)) throw new Error("FORBIDDEN_UPGRADE");
  if (!isPaidPlan(plan)) throw new Error("INVALID_PLAN");
  const priceId = priceIdForPlan(env, plan);
  if (!priceId) throw new Error("STRIPE_PRICE_NOT_CONFIGURED");
  const base = baseUrl(env) || "http://localhost:8787";

  const params = new URLSearchParams();
  params.set("mode", "subscription");
  params.set("success_url", `${base}/app/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`);
  params.set("cancel_url", `${base}/app/billing?checkout=cancel`);
  params.set("line_items[0][price]", priceId);
  params.set("line_items[0][quantity]", "1");
  params.set("client_reference_id", ctx.orgId);
  params.set("metadata[orgId]", ctx.orgId);
  params.set("metadata[plan]", plan);
  params.set("metadata[createdByUserId]", ctx.userId);
  params.set("subscription_data[metadata][orgId]", ctx.orgId);
  params.set("subscription_data[metadata][plan]", plan);
  // Reuse the org's Stripe customer when one exists, so the portal and webhooks
  // always resolve to the same organization.
  const row = await withTenantTx(env, ctx, (tx) => getBillingRow(tx, ctx.orgId));
  if (row.stripe_customer_id) params.set("customer", row.stripe_customer_id);
  params.set("allow_promotion_codes", "true");

  const session = await stripeApi(env, "/checkout/sessions", "POST", params);
  const sessionId = String(session.id || "");
  const url = String(session.url || "");
  if (!sessionId || !url) throw new Error("STRIPE_SESSION_INVALID");
  await recordCheckoutSession(env, ctx, { sessionId, plan, stripeCustomerId: session.customer ?? null });
  return { url, sessionId };
}

export async function createBillingPortalSession(env: BillingDbEnv, ctx: TenantContext): Promise<{ url: string }> {
  if (!isAdmin(ctx)) throw new Error("FORBIDDEN_UPGRADE");
  const row = await withTenantTx(env, ctx, (tx) => getBillingRow(tx, ctx.orgId));
  if (!row.stripe_customer_id) throw new Error("NO_STRIPE_CUSTOMER");
  const base = baseUrl(env) || "http://localhost:8787";
  const params = new URLSearchParams();
  params.set("customer", row.stripe_customer_id);
  params.set("return_url", `${base}/app/billing`);
  const session = await stripeApi(env, "/billing_portal/sessions", "POST", params);
  const url = String(session.url || "");
  if (!url) throw new Error("STRIPE_PORTAL_INVALID");
  return { url };
}

// ---------------------------------------------------------------------------
// Checkout session records
// ---------------------------------------------------------------------------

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

export type CheckoutSessionRecord = {
  org_id: string; plan: string; status: string;
  stripe_customer_id: string | null; stripe_subscription_id: string | null;
};

export async function getCheckoutSessionById(env: BillingDbEnv, sessionId: string): Promise<CheckoutSessionRecord | null> {
  const client = await getTenantClient(env, "shared");
  const r = await client.query(`SELECT org_id, plan, status, stripe_customer_id, stripe_subscription_id FROM billing_checkout_lookup($1)`, [sessionId]);
  return (r.rows[0] as unknown as CheckoutSessionRecord) ?? null;
}

export async function markCheckoutSessionStatus(env: BillingDbEnv, sessionId: string, status: string, stripeCustomerId?: string | null, stripeSubscriptionId?: string | null): Promise<void> {
  const session = await getCheckoutSessionById(env, sessionId);
  if (!session) return;
  const client = await getTenantClient(env, "shared");
  await forTenant(client, session.org_id, async (tx) => {
    await tx.query(
      `UPDATE billing_checkout_sessions SET status=$2, stripe_customer_id=COALESCE($3,stripe_customer_id), stripe_subscription_id=COALESCE($4,stripe_subscription_id), updated_at=now() WHERE session_id=$1`,
      [sessionId, status, stripeCustomerId ?? null, stripeSubscriptionId ?? null],
    );
  });
}

// ---------------------------------------------------------------------------
// Webhook event bookkeeping (verified webhook path only)
// ---------------------------------------------------------------------------

export async function claimStripeEvent(env: BillingDbEnv, event: {
  id: string; type: string; orgId?: string | null; objectId?: string | null; created?: number | null;
}): Promise<boolean> {
  const client = await getTenantClient(env, "shared");
  const r = await client.query(`SELECT stripe_event_claim($1,$2,$3,$4,$5) AS claimed`, [
    event.id, event.type, event.orgId ?? null, event.objectId ?? null, event.created ?? null,
  ]);
  return Boolean((r.rows[0] as any)?.claimed);
}

export async function markStripeEvent(env: BillingDbEnv, eventId: string, status: string, note?: string | null): Promise<void> {
  const client = await getTenantClient(env, "shared");
  await client.query(`SELECT stripe_event_mark($1,$2,$3)`, [eventId, status, note ?? null]);
}

async function maxProcessedBillingEvent(env: BillingDbEnv, orgId: string, excludeEventId: string): Promise<number | null> {
  const client = await getTenantClient(env, "shared");
  const r = await client.query(`SELECT stripe_event_max_created($1,$2) AS max_created`, [orgId, excludeEventId]);
  const v = (r.rows[0] as any)?.max_created;
  return v === null || v === undefined ? null : Number(v);
}

async function orgForCustomer(env: BillingDbEnv, customerId: string | null | undefined): Promise<string | null> {
  if (!customerId) return null;
  const client = await getTenantClient(env, "shared");
  const r = await client.query(`SELECT billing_org_for_customer($1) AS org_id`, [String(customerId)]);
  return ((r.rows[0] as any)?.org_id as string) ?? null;
}

async function orgForSubscription(env: BillingDbEnv, subscriptionId: string | null | undefined): Promise<string | null> {
  if (!subscriptionId) return null;
  const client = await getTenantClient(env, "shared");
  const r = await client.query(`SELECT billing_org_for_subscription($1) AS org_id`, [String(subscriptionId)]);
  return ((r.rows[0] as any)?.org_id as string) ?? null;
}

// ---------------------------------------------------------------------------
// Applying subscription state inside the tenant's RLS context
// ---------------------------------------------------------------------------

export async function applySubscriptionState(env: BillingDbEnv, input: {
  orgId: string;
  plan?: PlanName | null;
  subscriptionStatus: string;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  stripePriceId?: string | null;
  currentPeriodStart?: string | null;
  currentPeriodEnd?: string | null;
  cancelAtPeriodEnd?: boolean;
  eventId: string;
  eventType: string;
}): Promise<void> {
  const client = await getTenantClient(env, "shared");
  await forTenant(client, input.orgId, async (tx) => {
    const row = await ensureBillingRow(tx, input.orgId);
    const plan = input.plan ?? planFromName(row.plan);
    const limit = limitForPlan(plan);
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
      [
        input.orgId, plan, input.subscriptionStatus, input.stripeCustomerId ?? null,
        input.stripeSubscriptionId ?? null, input.stripePriceId ?? null,
        input.currentPeriodStart ?? null, input.currentPeriodEnd ?? null,
        input.cancelAtPeriodEnd ?? false, limit,
      ],
    );
    await tx.query(
      `INSERT INTO billing_audit (org_id, actor_user_id, action, details) VALUES ($1,NULL,$2,$3::jsonb)`,
      [input.orgId, "stripe_subscription_applied", JSON.stringify({
        eventId: input.eventId, eventType: input.eventType, plan, subscriptionStatus: input.subscriptionStatus,
      })],
    );
  });
}

// ---------------------------------------------------------------------------
// Webhook signature verification
// ---------------------------------------------------------------------------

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
  if (a.length !== b.length) return false;
  let o = 0;
  for (let i = 0; i < a.length; i++) o |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return o === 0;
}

// ---------------------------------------------------------------------------
// Webhook handler
// ---------------------------------------------------------------------------

export type StripeWebhookOutcome = { ok: boolean; status: number; message: string; applied?: boolean; reason?: string };

type SubscriptionLike = {
  id?: string;
  status?: string;
  customer?: string | null;
  cancel_at_period_end?: boolean;
  current_period_start?: number;
  current_period_end?: number;
  items?: { data?: Array<{ price?: { id?: string }; current_period_start?: number; current_period_end?: number }> };
};

function periodIso(obj: SubscriptionLike): { start: string | null; end: string | null } {
  const item = obj.items?.data?.[0];
  const start = obj.current_period_start ?? item?.current_period_start;
  const end = obj.current_period_end ?? item?.current_period_end;
  return {
    start: start ? new Date(Number(start) * 1000).toISOString() : null,
    end: end ? new Date(Number(end) * 1000).toISOString() : null,
  };
}

async function applyFromSubscription(
  env: BillingDbEnv,
  orgId: string,
  sub: SubscriptionLike,
  eventId: string,
  eventType: string,
): Promise<void> {
  const priceId = sub.items?.data?.[0]?.price?.id ?? null;
  const mapped = planForPriceId(env, priceId);
  const period = periodIso(sub);
  await applySubscriptionState(env, {
    orgId,
    plan: mapped, // null keeps the stored plan (unknown price is logged, never guessed)
    subscriptionStatus: String(sub.status || "inactive"),
    stripeCustomerId: sub.customer ?? null,
    stripeSubscriptionId: sub.id ?? null,
    stripePriceId: priceId,
    currentPeriodStart: period.start,
    currentPeriodEnd: period.end,
    cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
    eventId,
    eventType,
  });
}

async function retrieveSubscription(env: BillingDbEnv, subscriptionId: string): Promise<SubscriptionLike | null> {
  try {
    return await stripeApi(env, `/subscriptions/${encodeURIComponent(subscriptionId)}`, "GET");
  } catch {
    return null;
  }
}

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

  const obj = event?.data?.object ?? {};
  const isCheckout = eventType.startsWith("checkout.session.");
  const isSubscriptionEvent = eventType.startsWith("customer.subscription.");
  const isInvoice = eventType === "invoice.paid" || eventType === "invoice.payment_failed";

  // Resolve the owning organization from server-stored mappings, never from
  // metadata or client input.
  let orgId: string | null = null;
  let checkout: CheckoutSessionRecord | null = null;
  let payment: { org_id: string; so_id: string; status: string; amount_cents: number; currency: string } | null = null;
  if (isCheckout) {
    checkout = await getCheckoutSessionById(env, String(obj.id || ""));
    if (!checkout) {
      const { getPaymentCheckoutSessionById } = await import("./payments-service");
      payment = await getPaymentCheckoutSessionById(env, String(obj.id || ""));
    }
    orgId = checkout?.org_id ?? payment?.org_id ?? null;
  } else if (isSubscriptionEvent) {
    orgId = (await orgForSubscription(env, obj.id)) ?? (await orgForCustomer(env, obj.customer));
  } else if (isInvoice) {
    const subId = obj.subscription ?? obj?.parent?.subscription_details?.subscription ?? null;
    orgId = (await orgForSubscription(env, subId)) ?? (await orgForCustomer(env, obj.customer));
  }

  const objectId = String(obj.id || obj.subscription || "");
  if (!(await claimStripeEvent(env, { id: eventId, type: eventType, orgId, objectId, created: eventCreated }))) {
    return { ok: true, status: 200, message: "Duplicate event ignored", applied: false, reason: "duplicate_event" };
  }

  if (orgId && eventCreated && (isSubscriptionEvent || isCheckout)) {
    const maxCreated = await maxProcessedBillingEvent(env, orgId, eventId);
    if (maxCreated !== null && eventCreated < maxCreated) {
      await markStripeEvent(env, eventId, "ignored_old", "older_than_newer_billing_state");
      return { ok: true, status: 200, message: "Stale event ignored", applied: false, reason: "stale_event" };
    }
  }

  if (isCheckout) {
    if (payment) {
      const sessionId = String(obj.id || "");
      if (eventType === "checkout.session.completed" || eventType === "checkout.session.async_payment_succeeded") {
        const isPaid = obj.payment_status === "paid" || eventType === "checkout.session.async_payment_succeeded";
        if (!isPaid) {
          await markStripeEvent(env, eventId, "processed", "payment_pending");
          return { ok: true, status: 200, message: "Payment pending", applied: false, reason: "payment_pending" };
        }
        // The verified session must match the amount we stored from the DB.
        if (Number(obj.amount_total) !== Number(payment.amount_cents) || String(obj.currency || "usd") !== payment.currency) {
          await markStripeEvent(env, eventId, "rejected", "amount_or_currency_mismatch");
          return { ok: true, status: 200, message: "Payment amount mismatch ignored", applied: false, reason: "amount_mismatch" };
        }
        const { markPaymentSessionPaid } = await import("./payments-service");
        await markPaymentSessionPaid(env, sessionId, obj.payment_intent ?? null);
        return { ok: true, status: 200, message: "Payment completed", applied: true };
      }
      if (eventType === "checkout.session.async_payment_failed" || eventType === "checkout.session.expired") {
        const { markPaymentSessionFailed } = await import("./payments-service");
        await markPaymentSessionFailed(env, sessionId, eventType.endsWith("expired") ? "expired" : "failed");
        await markStripeEvent(env, eventId, "processed", "payment_not_completed");
        return { ok: true, status: 200, message: "Payment failure recorded", applied: false };
      }
      await markStripeEvent(env, eventId, "processed", "payment_checkout_event_ignored");
      return { ok: true, status: 200, message: "Payment checkout event ignored", applied: false };
    }
    if (!checkout) return { ok: true, status: 200, message: "Unknown checkout session ignored", applied: false, reason: "unknown_session" };
    if (eventType === "checkout.session.completed" || eventType === "checkout.session.async_payment_succeeded") {
      const subId = typeof obj.subscription === "string" ? obj.subscription : null;
      const customerId = typeof obj.customer === "string" ? obj.customer : null;
      if (subId) {
        const sub = await retrieveSubscription(env, subId);
        if (sub) {
          await applyFromSubscription(env, checkout.org_id, sub, eventId, eventType);
        } else {
          // Do not grant a plan without verified subscription state; subscription.* events will arrive.
          await markStripeEvent(env, eventId, "processed_no_state", "subscription_fetch_failed");
        }
      }
      await markCheckoutSessionStatus(env, String(obj.id || ""), "completed", customerId, subId);
      return { ok: true, status: 200, message: "Checkout processed", applied: true };
    }
    if (eventType === "checkout.session.async_payment_failed" || eventType === "checkout.session.expired") {
      await markCheckoutSessionStatus(env, String(obj.id || ""), eventType.endsWith("expired") ? "expired" : "payment_failed", obj.customer ?? null, obj.subscription ?? null);
      await markStripeEvent(env, eventId, "processed", "checkout_not_completed");
      return { ok: true, status: 200, message: "Checkout failure recorded", applied: false };
    }
    return { ok: true, status: 200, message: "Checkout event ignored", applied: false };
  }

  if (isSubscriptionEvent) {
    if (!orgId) return { ok: true, status: 200, message: "Unknown subscription ignored", applied: false, reason: "unknown_subscription" };
    if (eventType === "customer.subscription.deleted") {
      await applySubscriptionState(env, {
        orgId,
        plan: null,
        subscriptionStatus: "canceled",
        stripeCustomerId: obj.customer ?? null,
        stripeSubscriptionId: obj.id ?? null,
        stripePriceId: obj?.items?.data?.[0]?.price?.id ?? null,
        cancelAtPeriodEnd: false,
        eventId,
        eventType,
      });
      return { ok: true, status: 200, message: "Subscription canceled", applied: true };
    }
    await applyFromSubscription(env, orgId, obj as SubscriptionLike, eventId, eventType);
    return { ok: true, status: 200, message: "Subscription processed", applied: true };
  }

  if (isInvoice) {
    if (!orgId) return { ok: true, status: 200, message: "Unknown invoice subscription ignored", applied: false, reason: "unknown_subscription" };
    const subId = obj.subscription ?? obj?.parent?.subscription_details?.subscription ?? null;
    if (eventType === "invoice.paid" && subId) {
      const sub = await retrieveSubscription(env, String(subId));
      if (sub) {
        await applyFromSubscription(env, orgId, sub, eventId, eventType);
        return { ok: true, status: 200, message: "Invoice paid processed", applied: true };
      }
    }
    if (eventType === "invoice.payment_failed") {
      const sub = subId ? await retrieveSubscription(env, String(subId)) : null;
      if (sub) {
        await applyFromSubscription(env, orgId, sub, eventId, eventType);
      } else {
        await applySubscriptionState(env, { orgId, plan: null, subscriptionStatus: "past_due", eventId, eventType });
      }
      return { ok: true, status: 200, message: "Payment failure recorded", applied: true };
    }
    return { ok: true, status: 200, message: "Invoice event processed without state change", applied: false };
  }

  await markStripeEvent(env, eventId, "ignored_unhandled_type");
  return { ok: true, status: 200, message: "Event ignored", applied: false, reason: "unhandled_type" };
}
