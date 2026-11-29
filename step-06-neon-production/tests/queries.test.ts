import { describe, expect, it } from "vitest";
import type { Queryable } from "../src/db/pg-client";
import {
  BUSINESS_QUESTIONS,
  answerBusinessQuestion,
  insertOrder,
  listOrders,
  salesSummary,
} from "../src/db/queries";

interface Call {
  text: string;
  params?: unknown[];
}

function fake(rows: Record<string, unknown>[] = []): { db: Queryable; calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    db: {
      query: async (text: string, params?: unknown[]) => {
        calls.push({ text, params });
        return { rows };
      },
    } as Queryable,
  };
}

describe("fixed, tenant-scoped production SQL", () => {
  it("binds org_id in all ten questions", async () => {
    for (const question of BUSINESS_QUESTIONS) {
      const { db, calls } = fake([{ ok: 1 }]);
      await answerBusinessQuestion(db, "org_A", question, { limit: 5 });
      expect(calls).toHaveLength(1);
      expect(calls[0]?.params?.[0]).toBe("org_A");
      expect(calls[0]?.text).toContain("org_id = $1");
    }
  });

  it("uses keyset pagination with a bound cursor and capped limit", async () => {
    const rows = Array.from({ length: 6 }, (_, i) => ({
      order_id: `o-${i}`,
      order_date: `2026-01-0${i + 1}`,
    }));
    const { db, calls } = fake(rows);
    const page = await listOrders(db, "org_A", {
      limit: 5,
      startDate: "2026-01-01",
      customerId: "cus_1",
      productId: "prd_1",
    });
    expect(page.items).toHaveLength(5);
    expect(page.nextCursor).toBeTruthy();
    expect(calls[0]?.params?.[0]).toBe("org_A");
    expect(calls[0]?.params?.at(-1)).toBe(6);

    const second = fake([]);
    await listOrders(second.db, "org_A", { limit: 5, cursor: page.nextCursor ?? undefined });
    expect(second.calls[0]?.params?.[5]).toBeTruthy();
  });

  it("summarises by month, product and customer without raw rows", async () => {
    for (const groupBy of ["month", "product", "customer"] as const) {
      const { db, calls } = fake([{ label: "x", revenue: "1" }]);
      await salesSummary(db, "org_A", groupBy);
      expect(calls[0]?.params).toEqual(["org_A"]);
      expect(calls[0]?.text).not.toContain("SELECT *");
    }
  });

  it("inserts an order and its items with bound parameters", async () => {
    const priceResult = { rows: [{ list_price: "189.00" }] };
    const calls: Call[] = [];
    const db = {
      query: async (text: string, params?: unknown[]) => {
        calls.push({ text, params });
        return priceResult;
      },
    } as Queryable;
    const orderId = await insertOrder(db, "org_A", {
      customerId: "cus_1",
      items: [{ productId: "prd_1", quantity: 2 }],
    });
    expect(orderId).toMatch(/^o-/);
    expect(calls).toHaveLength(3);
    expect(calls[0]?.params?.[0]).toBe("org_A");
    expect(calls[2]?.params).toEqual(["org_A", orderId, "prd_1", 2, "189.00"]);
  });
});
