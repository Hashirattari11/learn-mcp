import { describe, expect, it } from "vitest";
import prompts from "../evals/prompts.json";

describe("Step 19 dashboard evals", () => {
  it("has 20 realistic prompts with expected tool and widget", () => {
    expect(Array.isArray(prompts)).toBe(true);
    expect(prompts.length).toBe(20);
    for (const p of prompts as any[]) {
      expect(typeof p.id).toBe("string");
      expect(typeof p.intent).toBe("string");
      expect(typeof p.prompt).toBe("string");
      expect(typeof p.expectedTool).toBe("string");
      expect("expectedWidget" in p).toBe(true);
    }
  });

  it("covers core dashboard widget types", () => {
    const widgets = new Set((prompts as any[]).map((p) => p.expectedWidget).filter(Boolean));
    expect(widgets.has("kpi-card")).toBe(true);
    expect(widgets.has("sales-chart")).toBe(true);
    expect(widgets.has("orders-table")).toBe(true);
    expect(widgets.has("order-form")).toBe(true);
    expect(widgets.has("task-status")).toBe(true);
  });
});
