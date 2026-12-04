import { describe, expect, it } from "vitest";

describe("Step 15 MCP Events", () => {
  it("1. defines event types order.created and sales.threshold_reached", async () => {
    const mod = await import("../src/events");
    const { EVENT_ORDER_CREATED, EVENT_THRESHOLD_REACHED } = mod;
    expect(EVENT_ORDER_CREATED).toBe("order.created");
    expect(EVENT_THRESHOLD_REACHED).toBe("sales.threshold_reached");
  });

  it("2. makes event IDs unique", async () => {
    const mod = await import("../src/events");
    const { eventId } = mod;
    const id1 = eventId();
    const id2 = eventId();
    expect(id1).toBeDefined();
    expect(id2).toBeDefined();
    expect(id1).not.toBe(id2);
  });

  it("3. makes order.created event with correct shape", async () => {
    const mod = await import("../src/events");
    const { makeOrderCreatedEvent } = mod;
    const event = makeOrderCreatedEvent({
      orderId: "o-1001",
      total: 189.0,
      customerName: "Karachi Foods",
      orgId: "org_A",
      userId: "user_1",
    });
    expect(event.type).toBe("order.created");
    expect(event.orderId).toBe("o-1001");
    expect(event.total).toBe(189.0);
    expect(event.customerName).toBe("Karachi Foods");
    expect(event.orgId).toBe("org_A");
    expect(event.userId).toBe("user_1");
    expect(event.eventId).toBeDefined();
    expect(event.createdAt).toBeDefined();
  });

  it("4. makes threshold_reached event with correct shape", async () => {
    const mod = await import("../src/events");
    const { makeThresholdReachedEvent } = mod;
    const event = makeThresholdReachedEvent({
      month: "2026-01",
      total: 50000,
      threshold: 45000,
      orgId: "org_A",
      userId: "user_1",
    });
    expect(event.type).toBe("sales.threshold_reached");
    expect(event.month).toBe("2026-01");
    expect(event.total).toBe(50000);
    expect(event.threshold).toBe(45000);
    expect(event.orgId).toBe("org_A");
    expect(event.userId).toBe("user_1");
    expect(event.eventId).toBeDefined();
    expect(event.createdAt).toBeDefined();
  });

  it("5. list_recent_events function exists", async () => {
    const mod = await import("../src/queue-publisher");
    expect(mod.listRecentEvents).toBeDefined();
  });

  it("6. subscribeEvent and unsubscribeEvent functions exist", async () => {
    const mod = await import("../src/queue-publisher");
    expect(mod.subscribeEvent).toBeDefined();
    expect(mod.unsubscribeEvent).toBeDefined();
  });
});