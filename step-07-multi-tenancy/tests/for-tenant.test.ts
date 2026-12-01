import { describe, expect, it } from "vitest";
import { forTenant, type Queryable } from "../src/db/pg-client";

interface Call {
  text: string;
  params?: unknown[];
}

function fakeQueryable(): { db: Queryable; calls: Call[] } {
  const calls: Call[] = [];
  const db = {
    query: async (text: string, params?: unknown[]) => {
      calls.push({ text, params });
      return { rows: [] as Record<string, unknown>[] };
    },
  } as Queryable;
  return { db, calls };
}

describe("forTenant", () => {
  it("sets the tenant as a bound, transaction-local parameter and commits", async () => {
    const { db, calls } = fakeQueryable();
    const result = await forTenant(db, "org_A", async () => "done");
    expect(result).toBe("done");
    expect(calls[0]?.text).toBe("BEGIN");
    expect(calls[1]?.text).toContain("set_config('app.tenant_id', $1, true)");
    expect(calls[1]?.params).toEqual(["org_A"]);
    expect(calls.at(-1)?.text).toBe("COMMIT");
  });

  it("rolls back when the tool throws", async () => {
    const { db, calls } = fakeQueryable();
    await expect(
      forTenant(db, "org_A", async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(calls.at(-1)?.text).toBe("ROLLBACK");
  });

  it("never interpolates the company into SQL text", async () => {
    const { db, calls } = fakeQueryable();
    await forTenant(db, "org_' OR 1=1 --", async () => undefined);
    expect(calls[1]?.text).not.toContain("OR 1=1");
    expect(calls[1]?.params?.[0]).toBe("org_' OR 1=1 --");
  });
});
