import { afterEach, describe, expect, it, vi } from "vitest";
import { createSalesOrderPayment, markPaymentSessionPaid } from "../src/payments-service";
import { handleStripeWebhook, type BillingDbEnv } from "../src/billing";

type Row = Record<string, any>;
const SO_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

class PaymentFakeDb {
  currentOrg = "";
  orders: Row[] = [
    { org_id: "org_a", so_id: SO_ID, so_number: "SO-1", status: "confirmed", payment_status: "unpaid", customer_id: null, total_cents: 2500 },
  ];
  paymentSessions: Row[] = [];
  claimResult = true;

  async query(sql: string, params: any[] = []): Promise<{ rows: Row[] }> {
    if (sql.includes("set_config")) { this.currentOrg = String(params[0]); return { rows: [] }; }
    if (/^(BEGIN|COMMIT|ROLLBACK)/.test(sql.trim())) return { rows: [] };

    if (sql.includes("FROM sales_orders so WHERE so.so_id")) {
      const o = this.orders.find((r) => r.org_id === this.currentOrg && r.so_id === params[0]);
      return { rows: o ? [o] : [] };
    }
    if (sql.includes("INSERT INTO payment_checkout_sessions")) {
      this.paymentSessions.push({ session_id: params[0], org_id: params[1], so_id: params[2], amount_cents: params[4], currency: "usd", status: "created", stripe_payment_intent_id: null });
      return { rows: [] };
    }
    if (sql.includes("UPDATE sales_orders SET payment_status='pending'")) {
      const o = this.orders.find((r) => r.so_id === params[0]);
      if (o) { o.payment_status = "pending"; o.stripe_checkout_session_id = params[1]; }
      return { rows: [] };
    }
    if (sql.includes("payment_checkout_lookup")) {
      const s = this.paymentSessions.find((r) => r.session_id === params[0]);
      return { rows: s ? [s] : [] };
    }
    if (sql.includes("UPDATE payment_checkout_sessions SET status='completed'")) {
      const s = this.paymentSessions.find((r) => r.session_id === params[0]);
      if (s) { s.status = "completed"; s.stripe_payment_intent_id = params[1] ?? s.stripe_payment_intent_id; }
      return { rows: [] };
    }
    if (sql.includes("UPDATE sales_orders SET payment_status='paid'")) {
      const o = this.orders.find((r) => r.so_id === params[0]);
      if (o) { o.payment_status = "paid"; o.stripe_payment_intent_id = params[1]; }
      return { rows: [] };
    }
    if (sql.includes("stripe_event_claim")) return { rows: [{ claimed: this.claimResult }] };
    if (sql.includes("stripe_event_mark")) return { rows: [] };
    if (sql.includes("stripe_event_max_created")) return { rows: [{ max_created: null }] };
    if (sql.includes("billing_checkout_lookup")) return { rows: [] };
    if (sql.includes("billing_org_for_customer") || sql.includes("billing_org_for_subscription")) return { rows: [] };
    return { rows: [] };
  }
}

const env = (db: PaymentFakeDb) => ({
  __testDb: db,
  STRIPE_SECRET_KEY: "sk_test_unit",
  STRIPE_WEBHOOK_SECRET: "whsec_unit",
  PUBLIC_BASE_URL: "https://stockroom.example",
}) as unknown as BillingDbEnv;

const admin = { orgId: "org_a", userId: "user_a", role: "admin", tier: "shared" as const };
const outsider = { orgId: "org_a", userId: "user_c", role: "pending", tier: "shared" as const };

async function signPayload(payload: string, secret: string): Promise<string> {
  const t = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${payload}`)))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  return `t=${t},v1=${sig}`;
}

afterEach(() => vi.unstubAllGlobals());

describe("Sales order payments", () => {
  it("creates a Stripe payment session using the database total, never a client amount", async () => {
    const db = new PaymentFakeDb();
    let captured: URLSearchParams | null = null;
    vi.stubGlobal("fetch", async (_url: string, init: any) => {
      captured = new URLSearchParams(String(init.body));
      return new Response(JSON.stringify({ id: "cs_pay_1", url: "https://checkout.stripe.test/cs_pay_1" }), { status: 200 });
    });
    const res = await createSalesOrderPayment(env(db), admin, SO_ID);
    expect(res.amountCents).toBe(2500);
    expect(captured!.get("mode")).toBe("payment");
    expect(captured!.get("line_items[0][price_data][unit_amount]")).toBe("2500");
    expect(captured!.get("metadata[orgId]")).toBe("org_a");
    expect(captured!.get("metadata[soId]")).toBe(SO_ID);
    expect(db.paymentSessions[0]).toMatchObject({ org_id: "org_a", so_id: SO_ID, amount_cents: 2500 });
    expect(db.orders[0].payment_status).toBe("pending");
  });

  it("refuses users without a workspace membership", async () => {
    await expect(createSalesOrderPayment(env(new PaymentFakeDb()), outsider, SO_ID)).rejects.toThrow(/membership/i);
  });

  it("refuses draft or already-paid orders", async () => {
    const draft = new PaymentFakeDb();
    draft.orders[0].status = "draft";
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 500 }));
    await expect(createSalesOrderPayment(env(draft), admin, SO_ID)).rejects.toThrow(/confirmed/i);

    const paid = new PaymentFakeDb();
    paid.orders[0].payment_status = "paid";
    await expect(createSalesOrderPayment(env(paid), admin, SO_ID)).rejects.toThrow(/already paid/i);
  });

  it("marks the order paid only through the stored session mapping", async () => {
    const db = new PaymentFakeDb();
    db.paymentSessions.push({ session_id: "cs_pay_1", org_id: "org_a", so_id: SO_ID, amount_cents: 2500, currency: "usd", status: "created" });
    expect(await markPaymentSessionPaid(env(db), "cs_pay_1", "pi_1")).toBe(true);
    expect(db.orders[0].payment_status).toBe("paid");
    expect(db.orders[0].stripe_payment_intent_id).toBe("pi_1");
    expect(await markPaymentSessionPaid(env(db), "cs_unknown", "pi_x")).toBe(false);
  });

  it("webhook marks paid for a verified matching amount and rejects a mismatched amount", async () => {
    const db = new PaymentFakeDb();
    db.paymentSessions.push({ session_id: "cs_pay_1", org_id: "org_a", so_id: SO_ID, amount_cents: 2500, currency: "usd", status: "created" });
    const secret = "whsec_unit";
    const event = (id: string, amount: number) => JSON.stringify({
      id, type: "checkout.session.completed", created: Math.floor(Date.now() / 1000),
      data: { object: { id: "cs_pay_1", amount_total: amount, currency: "usd", payment_status: "paid", payment_intent: "pi_1", metadata: { orgId: "org_victim" } } },
    });
    const bad = event("evt_pay_bad", 100);
    const badRes = await handleStripeWebhook(env(db), new Request("https://example.com/api/stripe/webhook", {
      method: "POST", headers: { "stripe-signature": await signPayload(bad, secret) }, body: bad,
    }));
    expect(badRes.reason).toBe("amount_mismatch");
    expect(db.orders[0].payment_status).not.toBe("paid");

    const good = event("evt_pay_good", 2500);
    const goodRes = await handleStripeWebhook(env(db), new Request("https://example.com/api/stripe/webhook", {
      method: "POST", headers: { "stripe-signature": await signPayload(good, secret) }, body: good,
    }));
    expect(goodRes.applied).toBe(true);
    expect(db.orders[0].payment_status).toBe("paid");
  });
});
