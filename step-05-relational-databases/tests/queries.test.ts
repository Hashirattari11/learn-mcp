import { describe, expect, it } from "vitest";
import type { Sql } from "../src/db/client";
import {
  BUSINESS_QUESTIONS,
  answerBusinessQuestion,
  compareDesigns,
  describeSchema,
} from "../src/db/queries";

interface Captured {
  sql: string;
  values: unknown[];
}

function fakeSql(rows: Record<string, unknown>[] = [{ ok: 1 }]): {
  sql: Sql;
  calls: Captured[];
} {
  const calls: Captured[] = [];
  const sql = (async (strings: TemplateStringsArray, ...values: unknown[]) => {
    calls.push({ sql: strings.join("?"), values });
    return rows;
  }) as Sql;
  return { sql, calls };
}

describe("fixed, tenant-scoped SQL", () => {
  it("exposes exactly ten named questions", () => {
    expect(BUSINESS_QUESTIONS).toHaveLength(10);
    expect(new Set(BUSINESS_QUESTIONS).size).toBe(10);
  });

  it("binds the company id in every named question", async () => {
    for (const question of BUSINESS_QUESTIONS) {
      const { sql, calls } = fakeSql();
      await answerBusinessQuestion(sql, "org_A", question, { limit: 5 });
      expect(calls).toHaveLength(1);
      expect(calls[0]?.values).toContain("org_A");
      expect(calls[0]?.sql.toLowerCase()).not.toContain("org_a");
    }
  });

  it("never interpolates model-supplied SQL", async () => {
    const { sql, calls } = fakeSql();
    await answerBusinessQuestion(sql, "org_A", "orders_in_date_range", {
      limit: 5,
      startDate: "'; DROP TABLE orders; --",
    });
    // The hostile string is a bound parameter, never part of the SQL text.
    expect(calls[0]?.values).toContain("'; DROP TABLE orders; --");
    expect(calls[0]?.sql).not.toContain("DROP TABLE");
  });

  it("describes only the five business tables", async () => {
    const { sql, calls } = fakeSql();
    await describeSchema(sql);
    expect(calls[0]?.sql).toContain("information_schema.columns");
    for (const table of ["customers", "categories", "products", "orders", "order_items"]) {
      expect(calls[0]?.sql).toContain(table);
    }
  });

  it("compares the flat and normalized answers and names the anomaly", async () => {
    const { sql } = fakeSql([{ customer: "Karachi Foods", city: "Karachi", revenue: 100 }]);
    const result = await compareDesigns(sql, "org_A");
    expect(result.question).toBe("best_customers");
    expect(result.anomaly).toContain("city");
    expect(result.distinctCitiesInFlatData).toContain("Karachi");
  });
});
