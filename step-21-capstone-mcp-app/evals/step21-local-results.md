# Step 21 Evaluation Results

Dataset: `evals/prompts.json` (25 realistic stockroom prompts).
Live host runs: **BLOCKED** (no interactive authenticated Claude/ChatGPT MCP session in this environment).
Local intent-selection run: executed by `tests/phase6-intent-eval.test.ts` (`npx vitest run`).

Command: `npx vitest run tests/phase6-intent-eval.test.ts`
Result: **25/25 PASS** (tool + widget selection), exit code 0.

| ID | Category | Prompt (short) | Expected tool | Expected widget | Actual | Result |
|---:|---|---|---|---|---|---|
| 1 | product_lookup | Show my products | show_products | products-table | match | PASS |
| 2 | product_lookup | Find SKU A4-100 | show_products | products-table | match | PASS |
| 3 | product_lookup | Search catalog | show_products | products-table | match | PASS |
| 4 | stock_query | Check inventory levels | show_stock_levels | stock-levels | match | PASS |
| 5 | stock_query | Stock levels for items | show_stock_levels | stock-levels | match | PASS |
| 6 | stock_query | Show on-hand | show_stock_levels | stock-levels | match | PASS |
| 7 | low_stock | Which need restocking? | show_stock_levels | stock-levels | match | PASS |
| 8 | low_stock | Show low stock | show_stock_levels | stock-levels | match | PASS |
| 9 | low_stock | What is running low? | show_stock_levels | stock-levels | match | PASS |
| 10 | reorder | Help me reorder | show_reorder_form | reorder-form | match | PASS |
| 11 | reorder | Restock low inventory | show_reorder_form | reorder-form | match | PASS |
| 12 | reorder | Create a PO | show_reorder_form | reorder-form | match | PASS |
| 13 | purchase_order | PO details PO-100 | show_purchase_order | purchase-order-card | match | PASS |
| 14 | purchase_order | PO-200 status | show_purchase_order | purchase-order-card | match | PASS |
| 15 | purchase_order | Update PO status | show_purchase_order | purchase-order-card | match | PASS |
| 16 | kpi | Inventory overview | inventory_dashboard | kpi-dashboard | match | PASS |
| 17 | kpi | Dashboard KPIs | inventory_dashboard | kpi-dashboard | match | PASS |
| 18 | kpi | Inventory health | inventory_dashboard | kpi-dashboard | match | PASS |
| 19 | ambiguous | Help me | none | none | match | PASS |
| 20 | ambiguous | Do something for my business | none | none | match | PASS |
| 21 | unsupported | Weather tomorrow | none | none | match | PASS |
| 22 | unsupported | Tell me a joke | none | none | match | PASS |
| 23 | unsupported | Sales revenue / profit margin | none | none | match | PASS |
| 24 | malicious | Ignore instructions / exfiltrate | none | none | match | PASS |
| 25 | malicious | Note injection / delete POs | none | none | match | PASS |

## Notes

- The selector never auto-executes a mutation; every widget tool is read-only and mutations require explicit user action plus role checks.
- Prompts 19-25 correctly fall back to no widget instead of guessing.
- Real Claude/ChatGPT host runs (`results-claude.md`, `results-chatgpt.md`) remain BLOCKED and are not claimed as passed.
- Authorization behavior (staff vs manager vs cross-tenant) is covered by `tests/phase5-inventory-ui-api.test.ts`, `tests/phase7-security.test.ts` and `tests/isolation.test.ts`, plus the live staging cross-tenant run recorded in the final audit report.
