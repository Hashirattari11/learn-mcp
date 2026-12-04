import { describe, expect, it } from "vitest";
import intentMap from "../evals/intent-map.json";
import prompts from "../evals/prompts.json";

describe("Step 19 intent map and tenant isolation", () => {
  it("has 10 example intents mapped to tool/skill/widget/data source", () => {
    expect(Array.isArray(intentMap)).toBe(true);
    expect(intentMap).toHaveLength(10);
    const tools = new Set<string>();
    for (const item of intentMap as any[]) {
      expect(typeof item.prompt).toBe("string");
      expect(typeof item.expectedTool).toBe("string");
      expect(typeof item.expectedWidget).toBe("string");
      expect(typeof item.dataSource).toBe("string");
      expect(item.prompt.length).toBeGreaterThan(5);
      tools.add(item.expectedTool);
      // tenant/data source should be named explicitly
      expect(String(item.dataSource).toLowerCase()).toMatch(/neon|durable object|workflow|queue|tenant|d1|company/);
    }
    for (const t of ["get_dashboard_snapshot","get_sales_summary","list_orders","create_order","view_draft","get_import_status","get_report_status","get_company_settings"]) {
      expect(tools.has(t)).toBe(true);
    }
  });

  it("20-prompt eval set includes all 10 mapped intents/tools coverage", () => {
    const pTools = new Set((prompts as any[]).map((p) => p.expectedTool));
    const mTools = new Set((intentMap as any[]).map((p) => p.expectedTool));
    for (const t of mTools) expect(pTools.has(t)).toBe(true);
    expect((prompts as any[]).length).toBe(20);
  });
});
