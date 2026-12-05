import { describe, expect, it } from "vitest";
import { createServer } from "../src/server";

describe("MCP server surface", () => {
  it("registers core inventory tools, widgets and selected extras without throwing", () => {
    const env = {
      KV: undefined,
      USER_STATE: undefined,
      COMPANY_USAGE: undefined,
    } as any;
    const server = createServer({ orgId: "org_test", userId: "user_test", role: "admin", tier: "shared" }, env);
    expect(server).toBeTruthy();
  });

  it("registers with the production-shaped bindings too", () => {
    const env = {
      KV: { get: async () => null, put: async () => {}, delete: async () => {} },
      USER_STATE: undefined,
      COMPANY_USAGE: undefined,
    } as any;
    const server = createServer({ orgId: "org_test", userId: "user_test", role: "member", tier: "shared" }, env);
    expect(server).toBeTruthy();
  });
});
