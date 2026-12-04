import { env } from "cloudflare:workers";
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import type { UserState } from "../src/durable-objects";
import { tenantObjectName, type TenantContext } from "../src/tenant";

const testEnv = env as unknown as { USER_STATE: DurableObjectNamespace<UserState> };

function ctx(orgId: string, userId: string): TenantContext {
  return { orgId, userId, role: "admin", tier: "shared" };
}
function owner(c: TenantContext) {
  return { orgId: c.orgId, userId: c.userId };
}
function stubFor(c: TenantContext) {
  return testEnv.USER_STATE.get(testEnv.USER_STATE.idFromName(tenantObjectName(c)));
}

describe("Step 13 UserState Durable Object", () => {
  it("routes each verified tenant to its own object id", () => {
    const a = ctx("org_A", "same-user");
    const b = ctx("org_B", "same-user");
    const other = ctx("org_A", "other-user");
    expect(tenantObjectName(a)).toBe("org:org_A:user:same-user");
    expect(testEnv.USER_STATE.idFromName(tenantObjectName(a)).equals(testEnv.USER_STATE.idFromName(tenantObjectName(b)))).toBe(false);
    expect(testEnv.USER_STATE.idFromName(tenantObjectName(a)).equals(testEnv.USER_STATE.idFromName(tenantObjectName(other)))).toBe(false);
  });

  it("persists a draft across calls and objects remain independent", async () => {
    const a = ctx(`org_persist_${Date.now()}`, "u1");
    const b = ctx(`org_persist_${Date.now()}`, "u2");
    const sa = stubFor(a);
    const sb = stubFor(b);
    await runInDurableObject(sa, (o) => o.setCustomer(owner(a), "cus_1"));
    await runInDurableObject(sa, (o) => o.addItem(owner(a), { productId: "prd_1", quantity: 2 }));
    await runInDurableObject(sb, (o) => o.setCustomer(owner(b), "cus_2"));
    const da = await runInDurableObject(sa, (o) => o.getDraft(owner(a)));
    const db = await runInDurableObject(sb, (o) => o.getDraft(owner(b)));
    expect(da?.customerId).toBe("cus_1");
    expect(da?.items).toEqual([{ productId: "prd_1", quantity: 2 }]);
    expect(db?.customerId).toBe("cus_2");
    expect(db?.items).toEqual([]);
  });

  it("clears a draft", async () => {
    const c = ctx(`org_clear_${Date.now()}`, "u1");
    const s = stubFor(c);
    await runInDurableObject(s, (o) => o.setCustomer(owner(c), "cus_1"));
    await runInDurableObject(s, (o) => o.clearDraft(owner(c)));
    expect(await runInDurableObject(s, (o) => o.getDraft(owner(c)))).toBeNull();
  });

  it("enforces exactly 20 writes per minute with concurrent calls", async () => {
    const c = ctx(`org_rl_${Date.now()}`, "u1");
    const s = stubFor(c);
    const results = await Promise.all(
      Array.from({ length: 25 }, () => runInDurableObject(s, (o) => o.checkWrite(owner(c)))),
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(20);
    expect(results.filter((r) => !r.allowed)).toHaveLength(5);
    expect(results.find((r) => !r.allowed)?.retryAfterMs).toBeGreaterThan(0);
  });

  it("refuses a different owner even if the stub is reused", async () => {
    const c = ctx(`org_owner_${Date.now()}`, "u1");
    const s = stubFor(c);
    await runInDurableObject(s, (o) => o.setCustomer(owner(c), "cus_1"));
    const intruder = { orgId: "org_other", userId: "u1" };
    await expect(runInDurableObject(s, (o) => o.getDraft(intruder))).rejects.toThrow("TENANT_MISMATCH");
  });

  it("expires a stale draft on alarm", async () => {
    const c = ctx(`org_alarm_${Date.now()}`, "u1");
    const s = stubFor(c);
    await runInDurableObject(s, (o) => o.setCustomer(owner(c), "cus_1"));
    await runInDurableObject(s, (_o, state) => state.storage.put("lastTouched", Date.now() - 25 * 60 * 60 * 1000));
    expect(await runDurableObjectAlarm(s)).toBe(true);
    expect(await runInDurableObject(s, (o) => o.getDraft(owner(c)))).toBeNull();
  });
});
