import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PLANS, PLAN_ORDER, planForPriceId, priceIdForPlan, effectivePlan, isActiveSubscription,
  verifyStripeSignature, handleStripeWebhook, createUpgradeCheckoutSession,
  applySubscriptionState, type BillingDbEnv,
} from "../src/billing";
import { renderBillingPage } from "../src/ui/extra-pages";

type Row = Record<string, any>;

class BillingFakeDb {
  currentOrg = "";
  billing: Row[] = [];
  checkout: Row[] = [];
  audit: Row[] = [];
  queries: string[] = [];
  claimResult = true;

  async query(sql: string, params: any[] = []): Promise<{ rows: Row[] }> {
    this.queries.push(sql);
    if (sql.includes("set_config")) { this.currentOrg = String(params[0]); return { rows: [] }; }
    if (/^(BEGIN|COMMIT|ROLLBACK)/.test(sql.trim())) return { rows: [] };

    if (sql.includes("INSERT INTO company_billing")) {
      if (!this.billing.find((r) => r.org_id === params[0])) {
        this.billing.push({ org_id: params[0], plan: "free", subscription_status: "inactive", monthly_call_limit: params[1], cancel_at_period_end: false });
      }
      return { rows: [] };
    }
    if (sql.includes("SELECT * FROM company_billing WHERE org_id=$1")) {
      return { rows: this.billing.filter((r) => r.org_id === params[0]) };
    }
    if (sql.includes("UPDATE company_billing SET")) {
      const row = this.billing.find((r) => r.org_id === params[0]);
      if (row) Object.assign(row, { plan: params[1], subscription_status: params[2] });
      return { rows: row ? [row] : [] };
    }
    if (sql.includes("INSERT INTO billing_checkout_sessions")) {
      this.checkout.push({ session_id: params[0], org_id: params[1], plan: params[3], stripe_customer_id: params[4] });
      return { rows: [] };
    }
    if (sql.includes("INSERT INTO billing_audit")) { this.audit.push({ org_id: params[0], action: params[1] }); return { rows: [] }; }
    if (sql.includes("billing_checkout_lookup")) {
      const rec = this.checkout.find((r) => r.session_id === params[0]);
      return { rows: rec ? [rec] : [] };
    }
    if (sql.includes("billing_org_for_customer") || sql.includes("billing_org_for_subscription")) return { rows: [] };
    if (sql.includes("stripe_event_claim")) return { rows: [{ claimed: this.claimResult }] };
    if (sql.includes("stripe_event_mark")) return { rows: [] };
    if (sql.includes("stripe_event_max_created")) return { rows: [{ max_created: null }] };
    if (sql.includes("UPDATE billing_checkout_sessions")) return { rows: [] };
    return { rows: [] };
  }
}

const baseEnv = (db: BillingFakeDb) => ({
  __testDb: db,
  STRIPE_SECRET_KEY: "sk_test_unit",
  STRIPE_WEBHOOK_SECRET: "whsec_unit",
  STRIPE_PRICE_STARTER: "price_starter",
  STRIPE_PRICE_GROWTH: "price_growth",
  STRIPE_PRICE_BUSINESS: "price_business",
  PUBLIC_BASE_URL: "https://stockroom.example",
}) as unknown as BillingDbEnv;

const admin = { orgId: "org_a", userId: "user_a", role: "admin", tier: "shared" as const };
const member = { orgId: "org_a", userId: "user_b", role: "member", tier: "shared" as const };

async function signPayload(payload: string, secret: string): Promise<string> {
  const t = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${payload}`)))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  return `t=${t},v1=${sig}`;
}

afterEach(() => vi.unstubAllGlobals());

describe("Billing plans", () => {
  it("defines exactly the four monthly plans at the required prices", () => {
    expect(PLAN_ORDER).toEqual(["free", "starter", "growth", "business"]);
    expect(PLANS.free.monthlyPriceUsd).toBe(0);
    expect(PLANS.free.label).toBe("Free Beta");
    expect(PLANS.starter.monthlyPriceUsd).toBe(19);
    expect(PLANS.growth.monthlyPriceUsd).toBe(49);
    expect(PLANS.business.monthlyPriceUsd).toBe(99);
    // Monthly-only model: there is no annual price anywhere.
    expect(JSON.stringify(PLANS)).not.toMatch(/annual|yearly/i);
  });

  it("maps server-side price IDs to plans and back", () => {
    const env = baseEnv(new BillingFakeDb());
    expect(planForPriceId(env, "price_starter")).toBe("starter");
    expect(planForPriceId(env, "price_growth")).toBe("growth");
    expect(planForPriceId(env, "price_business")).toBe("business");
    expect(planForPriceId(env, "price_unknown")).toBeNull();
    expect(priceIdForPlan(env, "growth")).toBe("price_growth");
    expect(priceIdForPlan(env, "free")).toBeNull();
  });

  it("only grants a paid plan while the subscription is active or trialing", () => {
    const row = (plan: any, subscription_status: string) => ({
      org_id: "org_a", plan, subscription_status, stripe_customer_id: null, stripe_subscription_id: null,
      stripe_price_id: null, current_period_start: null, current_period_end: null,
      monthly_call_limit: 5000, cancel_at_period_end: false, updated_at: "",
    });
    expect(effectivePlan(row("starter", "active"))).toBe("starter");
    expect(effectivePlan(row("growth", "trialing"))).toBe("growth");
    expect(effectivePlan(row("business", "past_due"))).toBe("free");
    expect(effectivePlan(row("business", "canceled"))).toBe("free");
    expect(effectivePlan(row("starter", "incomplete"))).toBe("free");
    expect(effectivePlan(null)).toBe("free");
    expect(isActiveSubscription("active")).toBe(true);
    expect(isActiveSubscription("unpaid")).toBe(false);
  });
});

describe("Stripe webhook signature", () => {
  it("accepts a valid signature and rejects tampering or missing headers", async () => {
    const payload = JSON.stringify({ id: "evt_1", type: "customer.subscription.updated" });
    const good = await signPayload(payload, "whsec_unit");
    expect(await verifyStripeSignature(payload, good, "whsec_unit")).toEqual({ ok: true });
    expect((await verifyStripeSignature(payload + "x", good, "whsec_unit")).ok).toBe(false);
    expect((await verifyStripeSignature(payload, good, "whsec_other")).ok).toBe(false);
    expect((await verifyStripeSignature(payload, null, "whsec_unit")).ok).toBe(false);
    const oldT = Math.floor(Date.now() / 1000) - 10_000;
    expect((await verifyStripeSignature(payload, `t=${oldT},v1=abc`, "whsec_unit")).ok).toBe(false);
  });

  it("rejects unsigned webhook requests before touching the database", async () => {
    const db = new BillingFakeDb();
    const res = await handleStripeWebhook(baseEnv(db), new Request("https://example.com/api/stripe/webhook", { method: "POST", body: "{}" }));
    expect(res.ok).toBe(false);
    expect(res.status).toBe(400);
    expect(db.queries.length).toBe(0);
  });

  it("never resolves the organization from event metadata", async () => {
    const db = new BillingFakeDb();
    const secret = "whsec_unit";
    const payload = JSON.stringify({
      id: "evt_meta", type: "checkout.session.completed", created: 100,
      data: { object: { id: "cs_unknown", customer: "cus_x", subscription: "sub_x", metadata: { orgId: "org_victim" } } },
    });
    const res = await handleStripeWebhook(baseEnv(db), new Request("https://example.com/api/stripe/webhook", {
      method: "POST", headers: { "stripe-signature": await signPayload(payload, secret) }, body: payload,
    }));
    expect(res.ok).toBe(true);
    expect(res.reason).toBe("unknown_session");
    expect(db.queries.some((q) => q.includes("UPDATE company_billing"))).toBe(false);
    expect(db.queries.some((q) => q.includes("set_config") && q.includes("org_victim"))).toBe(false);
  });

  it("ignores duplicate events", async () => {
    const db = new BillingFakeDb();
    db.claimResult = false;
    const payload = JSON.stringify({ id: "evt_dup", type: "customer.created", created: 1, data: { object: { id: "cus_1" } } });
    const res = await handleStripeWebhook(baseEnv(db), new Request("https://example.com/api/stripe/webhook", {
      method: "POST", headers: { "stripe-signature": await signPayload(payload, "whsec_unit") }, body: payload,
    }));
    expect(res.reason).toBe("duplicate_event");
  });
});

describe("Checkout and portal safety", () => {
  it("uses the server-side price ID and tenant metadata, never a client price", async () => {
    const db = new BillingFakeDb();
    let captured: URLSearchParams | null = null;
    vi.stubGlobal("fetch", async (_url: string, init: any) => {
      captured = new URLSearchParams(String(init.body));
      return new Response(JSON.stringify({ id: "cs_test_1", url: "https://checkout.stripe.test/cs_test_1", customer: null }), { status: 200 });
    });
    const session = await createUpgradeCheckoutSession(baseEnv(db), admin, "growth");
    expect(session.sessionId).toBe("cs_test_1");
    expect(captured!.get("mode")).toBe("subscription");
    expect(captured!.get("line_items[0][price]")).toBe("price_growth");
    expect(captured!.get("metadata[orgId]")).toBe("org_a");
    expect(captured!.get("subscription_data[metadata][orgId]")).toBe("org_a");
    expect(captured!.get("metadata[price]")).toBeNull();
    expect(db.checkout[0]).toMatchObject({ org_id: "org_a", plan: "growth" });
  });

  it("refuses checkout for non-admin members", async () => {
    await expect(createUpgradeCheckoutSession(baseEnv(new BillingFakeDb()), member, "starter")).rejects.toThrow("FORBIDDEN_UPGRADE");
  });

  it("refuses checkout when the plan price is not configured", async () => {
    const env = { __testDb: new BillingFakeDb(), STRIPE_SECRET_KEY: "sk_test", PUBLIC_BASE_URL: "https://x" } as unknown as BillingDbEnv;
    await expect(createUpgradeCheckoutSession(env, admin, "starter")).rejects.toThrow("STRIPE_PRICE_NOT_CONFIGURED");
  });
});

describe("Subscription state", () => {
  it("stores verified status and enforces RLS tenant context", async () => {
    const db = new BillingFakeDb();
    await applySubscriptionState(baseEnv(db), {
      orgId: "org_a", plan: "starter", subscriptionStatus: "active",
      stripeCustomerId: "cus_a", stripeSubscriptionId: "sub_a", stripePriceId: "price_starter",
      eventId: "evt_1", eventType: "customer.subscription.updated",
    });
    expect(db.billing[0]).toMatchObject({ org_id: "org_a", plan: "starter", subscription_status: "active" });
    expect(db.queries.some((q) => q.includes("set_config"))).toBe(true);
  });
});

describe("Billing page", () => {
  it("renders all four monthly plans with exact prices and no annual option", () => {
    const html = renderBillingPage();
    expect(html).toContain("Free Beta");
    expect(html).toContain("$19");
    expect(html).toContain("$49");
    expect(html).toContain("$99");
    expect(html).toContain("/mo");
    expect(html).toContain("No annual billing");
    expect(html).not.toMatch(/\/year|\/yr/i);
    expect(html).not.toContain('data-upgrade="free"');
    expect(html).toContain('data-upgrade="starter"');
    expect(html).toContain('data-upgrade="business"');
  });
});
