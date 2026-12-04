# Step 19 — Generative UI: An Intent-Driven Sales Dashboard

## Live MCP URL
- **BLOCKED** (deployment not performed; Cloudflare D1/Hyperdrive account limits prevent provisioning dedicated Step 19 infrastructure).

## What I built
- Added a composable widget library: **KPI card, table (orders), chart (sales), form (order), report, task status**.
- Added `get_dashboard_snapshot` tool returning live tenant-scoped Neon KPIs as a KPI card widget.
- Updated `monthly-sales-review` skill with intent-to-widget guidance and dashboard snapshot usage.
- Created 20-prompt dashboard evaluation set (`evals/prompts.json`) with expected tool and expected widget.
- Added `scripts/eval-dashboard.mjs` evaluation checklist script.

## 10 example intents mapped
| Intent | Tool | Widget |
|---|---|---|
| Dashboard overview / how are we doing | `get_dashboard_snapshot` | kpi-card |
| Executive KPI snapshot | `get_dashboard_snapshot` | kpi-card |
| Sales trend by month | `get_sales_summary` (month) | sales-chart |
| Revenue by product | `get_sales_summary` (product) | sales-chart |
| Revenue by customer | `get_sales_summary` (customer) | sales-chart |
| Recent/filtered orders | `list_orders` | orders-table |
| Create order | `create_order` | order-form |
| Import status | `get_import_status` | none/task-status depending on flow |
| Report/workflow status | `get_report_status` / `generate_sales_report` | task-status |
| Monthly review | `get_sales_summary` + `list_orders` + skill guidance | sales-chart/orders-table/report |

## Where generative UI worked well
- Intent mapping works well when tool descriptions clearly name the widget and use case.
- Composable widgets let the model pick KPI/chart/table/form/report based on user request.
- Reusing existing tenant-scoped tools keeps governance/auth consistent.

## Where a fixed UI would be better
- Highly repetitive operational workflows (same filters every day) benefit from fixed dashboards.
- Pixel-perfect layouts and cross-widget state are easier in a fixed app than model-composed widgets.
- Evals still need live client runs to prove widget selection quality in Claude/ChatGPT.

## Verification
- `npm run build:widgets` PASS
- `npm run typecheck` PASS
- `npm test` PASS (7 files, 25 passed, 2 skipped)
- `npx wrangler deploy --dry-run` PASS (structural; bindings contain Step 19 placeholders because dedicated infra not provisioned due account limits)
- Deployment: BLOCKED (D1/Hyperdrive account limits; no existing resources deleted/modified).