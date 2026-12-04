import { describe, expect, it, vi } from "vitest";
import { logToolCall } from "../src/observability";

describe("Step 19 observability", () => {
  it("logs structured tool_call JSON with required fields", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    logToolCall({
      event: "tool_call",
      tool: "list_orders",
      userId: "user_1",
      orgId: "org_1",
      durationMs: 12,
      ok: true,
      ts: "2026-12-03T00:00:00.000Z",
    });
    expect(spy).toHaveBeenCalledOnce();
    const payload = JSON.parse(String(spy.mock.calls[0][0]));
    expect(payload.event).toBe("tool_call");
    expect(payload.tool).toBe("list_orders");
    expect(payload.userId).toBe("user_1");
    expect(payload.orgId).toBe("org_1");
    expect(payload.durationMs).toBe(12);
    expect(payload.ok).toBe(true);
    spy.mockRestore();
  });

  it("logs errorType on failure and does not require secrets", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    logToolCall({
      event: "tool_call",
      tool: "create_order",
      userId: "user_1",
      orgId: "org_1",
      durationMs: 3,
      ok: false,
      errorType: "ToolError",
      ts: "2026-12-03T00:00:00.000Z",
    });
    const payload = JSON.parse(String(spy.mock.calls[0][0]));
    expect(payload.ok).toBe(false);
    expect(payload.errorType).toBe("ToolError");
    expect(JSON.stringify(payload)).not.toContain("Bearer ");
    spy.mockRestore();
  });
});
