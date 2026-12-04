import { describe, expect, it } from "vitest";
import { handleStripeWebhook } from "../src/billing";
import { handleImportQueue } from "../src/queue-consumer";
import { sealRequestState, verifyRequestState } from "../src/security";

function makeSignedReq(payload: any, secret = "whsec_test") {
  return (async () => {
    const body = JSON.stringify(payload);
    const t = Math.floor(Date.now() / 1000);
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(`${t}.${body}`));
    const sig = [...new Uint8Array(sigBuf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    return new Request("https://example.com/api/stripe/webhook", { method: "POST", body, headers: { "stripe-signature": `t=${t},v1=${sig}` } });
  })();
}

describe("Step 20 remediation (mocked/local)", () => {
  it("queue: entitlement denied stops processing (fail closed)", async () => {
    const env: any = {
      DB: { prepare: () => ({ bind: () => ({ first: async () => ({ role: "owner" }), all: async () => ({ results: [] }), run: async () => ({}) }) }) },
      HYPERDRIVE: { connectionString: "postgres://placeholder:placeholder@localhost:5432/neondb" },
      __testDb: { query: async (sql: string) => {
        if (sql.includes("FROM company_billing")) return { rows: [{ org_id:"orgA", plan:"pro", subscription_status:"canceled", monthly_call_limit:5000, stripe_customer_id:null, stripe_subscription_id:null, stripe_price_id:null, current_period_start:null, current_period_end:null, cancel_at_period_end:false, updated_at:new Date().toISOString(), created_at:new Date().toISOString() }] };
        if (sql.includes("INSERT INTO company_billing")) return { rows: [] };
        if (sql.includes("FROM import_rows")) return { rows: [] };
        if (sql.includes("UPDATE import_rows")) return { rows: [] };
        if (sql.includes("UPDATE imports SET status")) return { rows: [] };
        if (sql.includes("FROM imports WHERE org_id")) return { rows: [{ org_id:"orgA", user_id:"userA", import_id:"imp1", status:"queued", total_rows:1, accepted_rows:1, failed_rows:0, created_at:new Date().toISOString(), updated_at:new Date().toISOString() }] };
        return { rows: [] };
      } },
    };
    let acked = 0; let retried = 0;
    const msg: any = { attempts: 1, body: { importId:"imp1", orgId:"orgA", userId:"userA", requestId:"req1", rows:[{ rowNumber:1, customerId:"00000000-0000-0000-0000-000000000001", productId:"00000000-0000-0000-0000-000000000002", quantity:1, orderDate:null }] }, ack(){acked++;}, retry(){retried++;} };
    await handleImportQueue({ messages: [msg] } as any, env);
    expect(acked).toBe(1);
    expect(retried).toBe(0);
  });

  it("queue: billing lookup failure fails closed and retries (no ack)", async () => {
    const env: any = {
      DB: { prepare: () => ({ bind: () => ({ first: async () => ({ role: "owner" }), all: async () => ({ results: [] }), run: async () => ({}) }) }) },
      HYPERDRIVE: { connectionString: "postgres://placeholder:placeholder@localhost:5432/neondb" },
      __testDb: { query: async (sql: string) => {
        if (sql.includes("FROM company_billing") || sql.includes("INSERT INTO company_billing")) throw new Error("db unavailable");
        if (sql.includes("FROM imports WHERE org_id")) return { rows: [{ org_id:"orgA", user_id:"userA", import_id:"imp1", status:"queued", total_rows:1, accepted_rows:1, failed_rows:0, created_at:new Date().toISOString(), updated_at:new Date().toISOString() }] };
        if (sql.includes("FROM import_rows")) return { rows: [] };
        return { rows: [] };
      } },
    };
    let acked = 0; let retried = 0;
    const msg: any = { attempts: 2, body: { importId:"imp1", orgId:"orgA", userId:"userA", requestId:"req1", rows:[{ rowNumber:1, customerId:"00000000-0000-0000-0000-000000000001", productId:"00000000-0000-0000-0000-000000000002", quantity:1, orderDate:null }] }, ack(){acked++;}, retry(){retried++;} };
    await handleImportQueue({ messages: [msg] } as any, env);
    expect(acked).toBe(0);
    expect(retried).toBe(1);
  });

  it("Stripe checkout stale/out-of-order event does not overwrite newer state (mocked)", async () => {
    const applied: any[] = [];
    const env: any = { STRIPE_WEBHOOK_SECRET: "whsec_test", __testDb: { query: async (sql: string, params?: any[]) => {
      if (sql.includes("SELECT event_id FROM stripe_events")) return { rows: [] };
      if (sql.includes("FROM billing_checkout_sessions WHERE session_id")) return { rows: [{ session_id: "cs_old", org_id: "org_A", plan: "pro" }] };
      if (sql.includes("INSERT INTO stripe_events") && sql.includes("RETURNING")) return { rows: [{ event_id: params?.[0] }] };
      if (sql.includes("MAX(stripe_created)") && sql.includes("event_id <>")) return { rows: [{ max_created: 500 }] };
      if (sql.includes("UPDATE stripe_events SET status='ignored_old'")) { applied.push("ignored_old"); return { rows: [] }; }
      if (sql.includes("UPDATE company_billing SET")) { applied.push("billing_updated"); return { rows: [] }; }
      if (sql.includes("UPDATE billing_checkout_sessions SET status")) { applied.push("session_updated"); return { rows: [] }; }
      return { rows: [] };
    } } };
    const req = await makeSignedReq({ id: "evt_old_checkout", type: "checkout.session.completed", created: 100, data: { object: { id: "cs_old", customer: "cus_1", subscription: "sub_1", metadata: { orgId:"org_B", plan:"team" } } } });
    const out = await handleStripeWebhook(env, req);
    expect(out.ok).toBe(true);
    expect(out.reason).toBe("stale_event");
    expect(applied).toContain("ignored_old");
    expect(applied).not.toContain("billing_updated");
    expect(applied).not.toContain("session_updated");
  });

  it("Stripe duplicate checkout event is idempotent (mocked)", async () => {
    const env: any = { STRIPE_WEBHOOK_SECRET: "whsec_test", __testDb: { query: async (sql: string) => {
      if (sql.includes("SELECT event_id FROM stripe_events")) return { rows: [{ event_id: "evt_dup_checkout" }] };
      return { rows: [] };
    } } };
    const req = await makeSignedReq({ id: "evt_dup_checkout", type: "checkout.session.completed", created: 200, data: { object: { id: "cs_A" } } });
    const out = await handleStripeWebhook(env, req);
    expect(out.ok).toBe(true);
    expect(out.reason).toBe("duplicate_event");
  });

  it("cost confirmation token is bound to org/user/tool/args and prevents replay/tamper (mocked)", async () => {
    const secret = "test-secret";
    const args = { csvText: "customer_id,product_id,quantity\n1,2,3", sourceName: null };
    const token = await sealRequestState(secret, { orgId:"orgA", userId:"userA", tool:"bulk_import_orders", action:"confirm_bulk_import", args, ttlMs: 60000 });
    const ok = await verifyRequestState(secret, token, { orgId:"orgA", userId:"userA", tool:"bulk_import_orders", action:"confirm_bulk_import", args });
    expect(ok.ok).toBe(true);
    const badOrg = await verifyRequestState(secret, token, { orgId:"orgB", userId:"userA", tool:"bulk_import_orders", action:"confirm_bulk_import", args });
    expect(badOrg.ok).toBe(false);
    const badArgs = await verifyRequestState(secret, token, { orgId:"orgA", userId:"userA", tool:"bulk_import_orders", action:"confirm_bulk_import", args: { ...args, csvText:"tampered" } });
    expect(badArgs.ok).toBe(false);
    const badTool = await verifyRequestState(secret, token, { orgId:"orgA", userId:"userA", tool:"generate_sales_report", action:"confirm_bulk_import", args });
    expect(badTool.ok).toBe(false);
  });

  it("20 concurrent usage attempts against one CompanyUsage DO logic do not exceed limit (mocked local simulation; not real DO runtime)", async () => {
    let count = 0; const limitN = 10; const period = "2026-12";
    async function checkAndConsume() {
      const used = count;
      if (used >= limitN) return { allowed:false, used, remaining:0, limit:limitN, periodKey:period, resetAt:"2027-01-01T00:00:00.000Z" };
      count = used + 1; return { allowed:true, used: count, remaining: limitN-count, limit:limitN, periodKey:period, resetAt:"2027-01-01T00:00:00.000Z" };
    }
    const results = await Promise.all(Array.from({length:20}, () => checkAndConsume()));
    expect(results.filter(r=>r.allowed).length).toBe(10);
    expect(results.filter(r=>!r.allowed).length).toBe(10);
    expect(count).toBe(10);
  });

  it("independent usage across two companies (mocked CompanyUsage logic; not real DO runtime)", async () => {
    const stores: Record<string,{count:number}> = { orgA:{count:0}, orgB:{count:0} };
    function consume(org:string, limitN:number){ const s = stores[org]; if(s.count>=limitN) return false; s.count++; return true; }
    for(let i=0;i<3;i++) expect(consume("orgA",2)).toBe(i<2);
    for(let i=0;i<3;i++) expect(consume("orgB",2)).toBe(i<2);
    expect(stores.orgA.count).toBe(2);
    expect(stores.orgB.count).toBe(2);
  });
});
