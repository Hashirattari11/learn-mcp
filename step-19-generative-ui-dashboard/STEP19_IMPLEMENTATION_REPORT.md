# Step 19 Implementation Report

## 1. Official Step 19 Topic / Learning Objectives
**Topic:** Generative UI: An Intent-Driven Sales Dashboard.  
**Source:** `step-19-generative-ui-dashboard/README.md`.

**Objectives (from README):**
- Build an intent-driven sales dashboard where user asks in plain language and model chooses/fills right widgets with live Neon data.
- Design a composable widget library the model can choose from (KPI card, table, chart, form, report).
- Map 10 example intents to tools, skills and widgets.
- Feed widgets from Neon data, draft order in Durable Object, import status from queue, and report runs from Workflow.
- Update tools and monthly-sales-review skill so example intents produce right widget combinations.
- Add any missing tools.
- Write evaluation script of 20 realistic prompts with expected tool and widget for each.
- Evaluate in Claude and ChatGPT; reflect in NOTES.md.
- Keep tenant isolation scoped to caller's company.

## 2. Implementation Summary
- Copied Step 18 codebase into `step-19-generative-ui-dashboard` (excluding README, NOTES, node_modules, .wrangler, dist, .dev.vars) and renamed worker/package to Step 19.
- Added composable dashboard widgets: `kpi-card` and `report` (library now includes KPI card, orders table, sales chart, order form, report, task status).
- Added `get_dashboard_snapshot` tool (read-only, tenant-scoped) returning live Neon KPI data and `ui://stockroom/kpi-card.html`.
- Updated `monthly-sales-review` skill with dashboard/intent composition guidance and widget selection rules.
- Created 20-prompt eval set with expected tool + expected widget (`evals/prompts.json`) and `scripts/eval-dashboard.mjs`.
- Added `tests/dashboard.test.ts` for eval format and widget coverage.
- Updated wrangler names/queues/workflow names to Step 19; replaced Step 18 resource IDs with placeholders to avoid reusing previous infra.

## 3. Architecture Decisions
- **No new permanent auth architecture.** Reused existing Better Auth/OAuth/tenant model from Step 18.
- **Tenant isolation preserved.** New dashboard tool uses existing tenant-scoped `run()`/query helpers and no user-supplied org/user IDs.
- **Widget composition through tool metadata.** Tools declare `_meta.ui.resourceUri` for model/widget selection; skill provides intent guidance.
- **Isolated Step 19 naming.** Worker/queues/workflow/DB names renamed to Step 19; resource IDs left as placeholders pending provisioning.
- **No previous-step modification.** Steps 03–18 untouched.

## 4. Files Created / Modified
**Created:** `NOTES.md`, `STEP19_IMPLEMENTATION_REPORT.md`, `STEP19_TEST_REPORT.md`, `STEP19_RESOURCE_AUDIT.md`, `STEP19_DEPLOYMENT_REPORT.md`, `STEP19_FINAL_STATUS.md`, `widgets/src/kpi-card.tsx`, `widgets/src/report.tsx`, `scripts/eval-dashboard.mjs`, `tests/dashboard.test.ts`.  
**Modified:** `package.json`, `wrangler.jsonc`, `src/widgets.ts`, `src/widgets/generated.ts`, `scripts/build-widgets.mjs`, `src/business-tools.ts`, `src/skills.ts`, `evals/prompts.json`, and Step 18->19 ref updates in copied files (excluding README).  
**Not modified:** `README.md` (official/bootcamp-owned), no files outside Step 19.

## 5. 10 Intents Mapping
| Intent | Example prompt | Tool | Widget |
|---|---|---|---|
| Dashboard overview | “How are we doing this month?” | `get_dashboard_snapshot` | kpi-card |
| Executive KPI snapshot | “Show me an executive KPI snapshot...” | `get_dashboard_snapshot` | kpi-card |
| Sales trend by month | “Show me last quarter's sales trend by month.” | `get_sales_summary` groupBy=month | sales-chart |
| Revenue by product | “Which products are driving revenue?” | `get_sales_summary` groupBy=product | sales-chart |
| Revenue by customer | “Break down sales by customer...” | `get_sales_summary` groupBy=customer | sales-chart |
| Recent/filtered orders | “Show me recent orders in a table.” | `list_orders` | orders-table |
| Create order | “I want to place a new order...” | `create_order` | order-form |
| Import status | “Check status of bulk import...” | `get_import_status` | none (status text; can be paired with report) |
| Report/workflow status | “Check status of sales report run...” | `get_report_status` / `generate_sales_report` | task-status |
| Monthly review | “Prepare a monthly sales review...” | `get_sales_summary` + skill guidance | sales-chart / report/table as needed |

## 6. Security / Tenant Isolation
- Dashboard snapshot uses tenant-scoped DB queries via existing `run()` and `ctx.orgId`.
- No company/user ID accepted from tool input.
- Existing auth/role/CORS/security hardening inherited from Step 18.
- No secrets added to git. `.dev.vars` not created.

## 7. Known Issues / Limitations
- Dedicated Step 19 Cloudflare/Neon infra not provisioned due account limits (D1/Hyperdrive exhausted). wrangler config contains placeholders.
- Deployment and authenticated MCP E2E/cross-client not executed.
- Eval prompts created; live Claude/ChatGPT eval run not executed (no authenticated clients/credentials).