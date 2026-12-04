import { describe, expect, it } from "vitest";
import { tenantKey, tenantObjectName } from "../src/tenant";

describe("Step 18 tenant isolation", () => {
  const ctxA = { orgId: "org_A", userId: "user_1", role: "member", tier: "shared" as const };
  const ctxB = { orgId: "org_B", userId: "user_1", role: "member", tier: "shared" as const };

  it("tenantKey scopes cache keys by org", () => {
    expect(tenantKey(ctxA, "settings")).toBe("org:org_A:settings");
    expect(tenantKey(ctxB, "settings")).toBe("org:org_B:settings");
    expect(tenantKey(ctxA, "settings")).not.toBe(tenantKey(ctxB, "settings"));
  });

  it("tenantObjectName scopes Durable Object by org and user", () => {
    expect(tenantObjectName(ctxA)).toBe("org:org_A:user:user_1");
    expect(tenantObjectName(ctxB)).toBe("org:org_B:user:user_1");
    expect(tenantObjectName(ctxA)).not.toBe(tenantObjectName(ctxB));
  });

  it("same user in different orgs does not share object names", () => {
    const a = tenantObjectName({ orgId: "org_A", userId: "same", role: "member", tier: "shared" });
    const b = tenantObjectName({ orgId: "org_B", userId: "same", role: "member", tier: "shared" });
    expect(a).not.toEqual(b);
  });
});
