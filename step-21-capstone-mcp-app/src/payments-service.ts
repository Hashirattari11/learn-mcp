import { forTenant, getTenantClient } from "./db/pg-client";
import type { TenantContext } from "./tenant";
import { InventoryError, requireStaff } from "./inventory-service";
import { stripeApi, withTenantTx, type BillingDbEnv } from "./billing";

// One-off Stripe Payments for sales orders.
// The amount always comes from the database, never from the request body, and
// the order is marked paid only from a verified Stripe webhook event.

export type PaymentSessionRecord = {
  org_id: string;
  so_id: string;
  status: string;
  amount_cents: number;
  currency: string;
};

function appBase(env: BillingDbEnv): string {
  const u = env.PUBLIC_BASE_URL || env.BETTER_AUTH_URL || "";
  return String(u).replace(/\/$/, "");
}

export async function createSalesOrderPayment(
  env: BillingDbEnv,
  ctx: TenantContext,
  soId: string,
): Promise<{ url: string; sessionId: string; amountCents: number }> {
  requireStaff(ctx);
  if (!env.STRIPE_SECRET_KEY) {
    throw new InventoryError("BILLING_NOT_CONFIGURED", "Payments are not configured on this deployment yet.", true);
  }

  // Read the authoritative amount from the tenant's own order under RLS.
  const order = await withTenantTx(env, ctx, async (tx) => {
    const r = await tx.query(
      `SELECT so.so_id, so.so_number, so.status, so.payment_status, so.customer_id,
              COALESCE((SELECT SUM(soi.line_total_cents)::int FROM sales_order_items soi WHERE soi.so_id = so.so_id), 0) AS total_cents
       FROM sales_orders so WHERE so.so_id = $1`,
      [soId],
    );
    return r.rows[0] as any;
  });
  if (!order) throw new InventoryError("NOT_FOUND", "Sales order not found for this company.", true);
  if (order.payment_status === "paid") throw new InventoryError("CONFLICT", "This sales order is already paid.", true);
  if (order.status === "draft" || order.status === "cancelled") {
    throw new InventoryError("INVALID_TRANSITION", "Only a confirmed sales order can be paid.", true);
  }
  const total = Number(order.total_cents || 0);
  if (!Number.isFinite(total) || total <= 0) {
    throw new InventoryError("VALIDATION", "This sales order has no payable total.", true);
  }

  const base = appBase(env) || "http://localhost:8787";
  const params = new URLSearchParams();
  params.set("mode", "payment");
  params.set("success_url", `${base}/app/orders?payment=success&session_id={CHECKOUT_SESSION_ID}`);
  params.set("cancel_url", `${base}/app/orders?payment=cancel`);
  params.set("line_items[0][price_data][currency]", "usd");
  params.set("line_items[0][price_data][product_data][name]", `Sales order ${order.so_number}`);
  params.set("line_items[0][price_data][unit_amount]", String(total));
  params.set("line_items[0][quantity]", "1");
  params.set("client_reference_id", ctx.orgId);
  params.set("metadata[orgId]", ctx.orgId);
  params.set("metadata[soId]", String(order.so_id));
  params.set("payment_intent_data[metadata][orgId]", ctx.orgId);
  params.set("payment_intent_data[metadata][soId]", String(order.so_id));

  const session = await stripeApi(env, "/checkout/sessions", "POST", params);
  const sessionId = String(session.id || "");
  const url = String(session.url || "");
  if (!sessionId || !url) throw new Error("STRIPE_SESSION_INVALID");

  await withTenantTx(env, ctx, async (tx) => {
    await tx.query(
      `INSERT INTO payment_checkout_sessions (session_id, org_id, so_id, created_by_user_id, amount_cents, currency, status)
       VALUES ($1,$2,$3,$4,$5,'usd','created') ON CONFLICT (session_id) DO NOTHING`,
      [sessionId, ctx.orgId, String(order.so_id), ctx.userId, total],
    );
    await tx.query(
      `UPDATE sales_orders SET payment_status='pending', stripe_checkout_session_id=$2, updated_at=now()
       WHERE so_id=$1 AND payment_status <> 'paid'`,
      [String(order.so_id), sessionId],
    );
  });

  return { url, sessionId, amountCents: total };
}

export async function getPaymentCheckoutSessionById(env: BillingDbEnv, sessionId: string): Promise<PaymentSessionRecord | null> {
  const client = await getTenantClient(env, "shared");
  const r = await client.query(
    `SELECT org_id, so_id, status, amount_cents, currency FROM payment_checkout_lookup($1)`,
    [sessionId],
  );
  return (r.rows[0] as unknown as PaymentSessionRecord) ?? null;
}

/** Marks the sales order paid. Only the verified webhook path calls this. */
export async function markPaymentSessionPaid(env: BillingDbEnv, sessionId: string, paymentIntentId?: string | null): Promise<boolean> {
  const rec = await getPaymentCheckoutSessionById(env, sessionId);
  if (!rec) return false;
  const client = await getTenantClient(env, "shared");
  await forTenant(client, rec.org_id, async (tx) => {
    await tx.query(
      `UPDATE payment_checkout_sessions SET status='completed', stripe_payment_intent_id=COALESCE($2,stripe_payment_intent_id), updated_at=now() WHERE session_id=$1`,
      [sessionId, paymentIntentId ?? null],
    );
    await tx.query(
      `UPDATE sales_orders SET payment_status='paid', stripe_payment_intent_id=COALESCE($2,stripe_payment_intent_id), paid_at=now(), updated_at=now()
       WHERE so_id=$1 AND payment_status <> 'paid'`,
      [rec.so_id, paymentIntentId ?? null],
    );
  });
  return true;
}

export async function markPaymentSessionFailed(env: BillingDbEnv, sessionId: string, status: "failed" | "expired"): Promise<boolean> {
  const rec = await getPaymentCheckoutSessionById(env, sessionId);
  if (!rec) return false;
  const client = await getTenantClient(env, "shared");
  await forTenant(client, rec.org_id, async (tx) => {
    await tx.query(`UPDATE payment_checkout_sessions SET status=$2, updated_at=now() WHERE session_id=$1`, [sessionId, status]);
    await tx.query(`UPDATE sales_orders SET payment_status='failed', updated_at=now() WHERE so_id=$1 AND payment_status <> 'paid'`, [rec.so_id]);
  });
  return true;
}
