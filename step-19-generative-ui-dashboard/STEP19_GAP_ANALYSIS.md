# STEP19 Gap Analysis

## Scope / constraints
- Audited `step-19-generative-ui-dashboard` only (source, tests, widget registrations, tools, skills, eval scripts).
- Did **not** modify Steps 03?18. Did **not** create/delete/modify Cloudflare/Neon resources. Did **not** deploy. Did **not** upgrade Cloudflare limits. Did **not** reuse Step 18 resource IDs.
- Evidence is from local source/tests; no live Step 19 deployment exists (wrangler config contains placeholders).

## Official requirements checklist

| # | Requirement | Status | Evidence (exact paths) | Notes |
|---|---|---:|---|---|
| 1 | Composable KPI card widget | PASS | `widgets/src/kpi-card.tsx`; generated `src/widgets/kpi-card.html`, manifest `src/widgets/generated.ts` (`kpiCardHtml`); registered `src/widgets.ts` (`WIDGET_URIS.kpiCard`, "KPI card"); used by `src/business-tools.ts` `get_dashboard_snapshot` (`_meta.ui.resourceUri: WIDGET_URIS.kpiCard`, returns `title/subtitle/kpis`); build passed (`npm run build:widgets`, 6 widgets). | Renders loading/error/empty states; props parsed via `parseToolResult`. Not live-verified in Claude/ChatGPT. |
| 2 | Composable table widget | PASS | `widgets/src/orders-table.tsx`; `src/widgets/orders-table.html`; `src/widgets/generated.ts` (`ordersTableHtml`); registered `src/widgets.ts` (`WIDGET_URIS.ordersTable`); used by `src/business-tools.ts` `list_orders` (`registerAppTool`, `_meta.ui.resourceUri: WIDGET_URIS.ordersTable`). | Existing Step 18 table reused; supports paging/empty state in widget. |
| 3 | Composable chart widget | PASS | `widgets/src/sales-chart.tsx`; `src/widgets/sales-chart.html`; `src/widgets/generated.ts` (`salesChartHtml`); registered `src/widgets.ts` (`WIDGET_URIS.salesChart`); used by `src/business-tools.ts` `get_sales_summary`. | Renders chart from structured sales summary. |
| 4 | Composable form widget | PASS | `widgets/src/order-form.tsx`; `src/widgets/order-form.html`; `src/widgets/generated.ts` (`orderFormHtml`); registered `src/widgets.ts` (`WIDGET_URIS.orderForm`); used by `src/business-tools.ts` `create_order` (loads form when no args; creates order when args provided). | Form/create flow present in code; not live-E2E verified. |
| 5 | Composable report widget | PASS | `widgets/src/report.tsx`; `src/widgets/report.html`; `src/widgets/generated.ts` (`reportHtml`); registered `src/widgets.ts` (`WIDGET_URIS.report`); used by `src/workflow-tools.ts` (`get_report_status`/task result meta), `src/import-tools.ts` (`get_import_status`), `src/draft-tools.ts` (`view_draft`) after remediation. | Report widget normalizes title/subtitle/summary/sections and has loading/error/empty states. |
| 6 | Ten example intents mapped to tools, skills and widgets | PASS (artifact) / PARTIAL (live routing) | `evals/intent-map.json` (10 intents with prompt, expected tool, expected skill where relevant, expected widget, expected data source); `evals/prompts.json` (20 prompts incl. the 10); `tests/tenant-and-intents.test.ts`; `tests/dashboard.test.ts`. | Mapping exists and is test-checked. Actual model routing is not live-verified in Claude/ChatGPT. |
| 7 | Live Neon data integration | PASS (code) / BLOCKED (live proof) | `src/business-tools.ts` `get_dashboard_snapshot` calls `salesSummary(...)` via tenant-scoped `run()`/`getTenantClient`/`forTenant` (`src/db/pg-client.ts`); also `list_orders`, `get_sales_summary`, `create_order` query Neon. `src/db/queries.ts` contains SQL. | No Step 19 Neon branch/Hyperdrive deployed; dry-run/typecheck/tests pass but no live DB E2E. |
| 8 | Draft Durable Object integration | PASS (code) / BLOCKED (live proof) | `src/draft-tools.ts` uses `userStateStub(env, ctx)` (`DurableObjectNamespace USER_STATE`) and calls `getDraft/addItem/clearDraft/markDraftSubmitted`; tenant owner from verified context (`owner(ctx)`). `src/durable-objects.ts` defines DO. `wrangler.jsonc` binds USER_STATE/APP_STATE (placeholders). | No deployed DO/worker proof for Step 19. |
| 9 | Import status and queue integration | PASS (code) / BLOCKED (live proof) | `src/import-tools.ts` validates CSV, creates import record, enqueues batches to `env.ORDER_IMPORT_QUEUE.send` (`IMPORT_QUEUE`), reads status via `getImportForUser`/`listImportRowFailures`; `src/imports.ts` defines queue message/batching. `wrangler.jsonc` declares `stockroom-step19-order-imports` (+dlq) placeholders. | No deployed queue/consumer proof. |
| 10 | Workflow/report run integration | PASS (code) / BLOCKED (live proof) | `src/workflow-tools.ts` starts `env.SALES_REPORT_WORKFLOW.create` (generate/start), reads `getWorkflowStatus`, reads/writes report rows in Neon, enforces approval/tenant checks; `src/workflows.ts` defines workflow. `wrangler.jsonc` declares `stockroom-step19-sales-report` placeholder. | No deployed workflow proof. |
| 11 | Updated monthly-sales-review skill | PASS | `src/skills.ts` monthly-sales-review text includes dashboard composition guidance and references `get_dashboard_snapshot` (KPI card), `get_sales_summary` (chart), `list_orders` (table), create-order/form, report for narrative status/review. | Skill updated; not live model-evaluated. |
| 12 | Updated tools | PASS | `src/business-tools.ts` added `get_dashboard_snapshot` (tenant-scoped, read-only, KPI widget). Existing tools retained. `src/workflow-tools.ts`/`src/import-tools.ts`/`src/draft-tools.ts` wired report widget responses. | All registered in `src/server.ts`. |
| 13 | Evaluation script with 20 realistic prompts | PASS (local) / PARTIAL (live execution) | `scripts/eval-dashboard.mjs` loads `evals/prompts.json` and prints checklist; detects creds for live mode but does not execute live model calls. `evals/prompts.json` has 20 prompts. | Checklist script runs locally; no automated live Claude/ChatGPT run. |
| 14 | Expected tool and widget for every evaluation prompt | PASS | `evals/prompts.json` - all 20 entries contain `expectedTool` and `expectedWidget` (null only where explicitly none; current set uses concrete widgets/tools). `tests/dashboard.test.ts` asserts fields and widget coverage. | Verified by test. |
| 15 | Claude evaluation | NOT VERIFIED / BLOCKED | No live Claude MCP-connected run evidence; no `claude.png` in Step 19. | Requires authenticated MCP client + deployed Step 19 URL/credentials. |
| 16 | ChatGPT evaluation | NOT VERIFIED / BLOCKED | No live ChatGPT MCP-connected run evidence; no `chatgpt.png` in Step 19. | Requires authenticated MCP client + deployed Step 19 URL/credentials. |
| 17 | Evaluation/reflection documentation | PARTIAL | `NOTES.md`, `STEP19_TEST_REPORT.md`, `STEP19_FINAL_STATUS.md` document local checks and blockers; `evals/prompts.json`/`evals/intent-map.json` provide evaluation design. | Missing real Claude/ChatGPT run results/reflection and screenshots. |
| 18 | Tenant isolation | PASS (code/static) / BLOCKED (live cross-tenant E2E) | `src/business-tools.ts` uses `ctx.orgId` from verified context and `run()` => `forTenant(client, ctx.orgId, fn)`; no orgId/userId input on `get_dashboard_snapshot`. `src/import-tools.ts` scopes by `ctx.orgId`/`ctx.userId`. `src/workflow-tools.ts` checks tenant/run ownership. `src/draft-tools.ts` uses per-user DO owner. `tests/tenant-and-intents.test.ts` static assertions. Existing rate-limit/isolation patterns retained from Step 18. | No live two-tenant E2E against deployed Step 19 resources. |

## Widget audit (detailed)

| Widget | Source | Generated/resource | Registration | Input/props | Data binding | Error/empty/loading | Tests/evidence |
|---|---|---|---|---|---|---|---|
| KPI card | `widgets/src/kpi-card.tsx` | `src/widgets/kpi-card.html`, `src/widgets/generated.ts` export `kpiCardHtml` | `src/widgets.ts` `kpiCard` => `ui://stockroom/kpi-card.html`; tool meta in `get_dashboard_snapshot` | `title, subtitle, kpis[]` normalized | Reads `parseToolResult`; tool returns live Neon aggregates | Loading/error/empty card states present | Build passes; `tests/dashboard.test.ts` expects kpi-card; typecheck passes |
| Table | `widgets/src/orders-table.tsx` | `src/widgets/orders-table.html`, `ordersTableHtml` | `src/widgets.ts` ordersTable; `list_orders` tool | orders/cursor/limit style payload | Bound to list_orders structured result | Widget includes empty/loading handling (existing implementation) | Build/typecheck/tests pass |
| Chart | `widgets/src/sales-chart.tsx` | `src/widgets/sales-chart.html`, `salesChartHtml` | `src/widgets.ts` salesChart; `get_sales_summary` | summary rows/group | Bound to sales summary result | Existing widget states | Build/typecheck/tests pass |
| Form | `widgets/src/order-form.tsx` | `src/widgets/order-form.html`, `orderFormHtml` | `src/widgets.ts` orderForm; `create_order` | customers/products/form fields | Bound to create_order no-arg form payload and submit flow | Existing widget states | Build/typecheck/tests pass |
| Report | `widgets/src/report.tsx` | `src/widgets/report.html`, `reportHtml` | `src/widgets.ts` report; `get_report_status` + `view_draft` + `get_import_status` | `title/subtitle/summary/sections` | Bound to structuredContent; normalizes nested report | Loading, widget error, empty ("No report content available") | Build/typecheck/tests pass |

## Intent routing audit (10 intents)

Source: `evals/intent-map.json` (explicit). All 10 map to expected tool + widget + data source; skills included where relevant (monthly-sales-review).

| Intent | Expected tool | Expected skill | Expected widget | Data source | Connected in code? |
|---|---|---|---|---|---|
| Executive KPI overview | `get_dashboard_snapshot` | monthly-sales-review | kpi-card | Neon tenant-scoped SQL | Yes (tool registered; widget meta; skill references tool) |
| Sales trend chart | `get_sales_summary` | - | sales-chart | Neon sales summary | Yes |
| Browse orders table | `list_orders` | - | orders-table | Neon orders list | Yes |
| Create order form | `create_order` | - | order-form | Neon form data + order insert | Yes |
| Draft order review | `view_draft` | - | report | USER_STATE DO | Yes (after remediation) |
| CSV import status | `get_import_status` | - | report | Neon imports + queue state | Yes (after remediation) |
| Async report/workflow status | `get_report_status` | - | report | Neon report row + Workflow instance | Yes (after remediation) |
| Top products KPI | `get_dashboard_snapshot` | - | kpi-card | Neon aggregates | Yes |
| Monthly sales review (skill) | `get_sales_summary` | monthly-sales-review | sales-chart | Neon summary; skill composes snapshot/summary | Partial (skill instructs composition; model chooses) |
| Company/report context | `get_company_settings` | - | report | D1/tenant settings | Partial (tool exists; report widget mapping is by eval expectation, no dedicated widget meta on get_company_settings) |

**Gap:** model-driven routing is not executable-verified. One mapping (`get_company_settings` -> report widget) is declared in eval/intent artifacts but `get_company_settings` does not itself return report widget meta; client/model would need to compose.

## Data integration audit

| Source | Expected integration | Actual evidence | Verdict |
|---|---|---|---|
| Neon sales data | Live tenant-scoped SQL | `src/business-tools.ts` uses `getTenantClient/forTenant/run` and `salesSummary/listOrders/insertOrder`; `get_dashboard_snapshot` aggregates month/product/customer | CONNECTED IN CODE (not live-deployed) |
| Draft Durable Object | Per-user draft state | `src/draft-tools.ts` uses `userStateStub` + `getDraft/addItem/clearDraft/markDraftSubmitted`; owner built from verified `ctx.userId` | CONNECTED IN CODE (not live-deployed) |
| Import status and queue | Queue enqueue + DB status | `src/import-tools.ts` validates CSV, creates DB import record, `env.ORDER_IMPORT_QUEUE.send(batch)`, status read via DB queries | CONNECTED IN CODE (not live-deployed) |
| Workflow/report runs | Workflow create/status + DB report rows | `src/workflow-tools.ts` creates workflow instance, polls `instance.status()`, reads/writes report rows; task handlers present | CONNECTED IN CODE (not live-deployed) |

No mock data is presented as live data in code paths. Local tests use fixture/contract checks only.

## Tenant isolation audit

- Auth/tenant context comes from verified MCP auth context (`src/tenant.ts`, `src/server.ts`); tools receive `ctx`.
- `get_dashboard_snapshot` takes only optional `month`; no `orgId/userId/tenantId` input. Uses `ctx.orgId` and tenant-scoped `run()`.
- `forTenant` sets tenant transaction scope in `src/db/pg-client.ts` (architecture carried from Step 18).
- Import status is scoped by org/user in DB query (`getImportForUser` called with `ctx.orgId, ctx.userId`).
- Workflow/report status checks run ownership/tenant in workflow tools.
- Draft DO is keyed by per-user owner (not tenant-wide shared mutable object).
- Static test added: `tests/tenant-and-intents.test.ts` confirms no orgId input patterns in key tool files and dashboard tool uses `ctx.orgId`/run.
- **Gap:** no live cross-tenant E2E (two authenticated orgs) because Step 19 not deployed and no credentials.

## Evaluation audit

- `evals/prompts.json`: 20 prompts, all have `id/intent/prompt/expectedTool/expectedWidget` (verified by `tests/dashboard.test.ts`).
- `scripts/eval-dashboard.mjs`: checklist script; prints expected tool/widget; detects credentials but does not perform live model calls or score actual outputs.
- `evals/intent-map.json`: 10 explicit intents mapped.
- **Not verified:** real Claude/ChatGPT runs, actual output scoring, screenshots.

## Safe remediations applied (Step 19 only)

- `src/import-tools.ts`: added report widget metadata/structured fields for `get_import_status`; extended `ok()` to accept meta.
- `src/draft-tools.ts`: added report widget metadata/structured fields for `view_draft`; extended `ok()` to accept meta; added WIDGET_URIS import.
- `src/workflow-tools.ts`: changed `get_report_status` widget from task-status-only payload to report widget payload (kept task result fields).
- `evals/prompts.json`: aligned expectedWidget for view_draft/get_import_status/get_report_status/get_company_settings/search_sales_policy/find_products/list_recent_events/answer_business_question to `report` where report widget is the intended UI surface.
- `evals/intent-map.json`: added explicit 10-intent mapping.
- `tests/tenant-and-intents.test.ts`: added static/contract checks for intent map and tenant-input absence.

## External blockers (unchanged)

- No dedicated Step 19 Cloudflare D1/KV/Hyperdrive/Queue/Workflow/Neon resources provisioned; Cloudflare D1/Hyperdrive limits previously observed; no deletion/upgrade authorized.
- `wrangler.jsonc` contains placeholders (structural dry-run only).
- No deployed Step 19 URL, no smoke, no authenticated MCP E2E.
- No live Claude/ChatGPT 20-prompt evaluation runs; no `claude.png`/`chatgpt.png`.
