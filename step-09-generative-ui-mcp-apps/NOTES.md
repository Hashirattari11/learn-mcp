# Step 09 — Generative UI with MCP Apps

## Live MCP endpoint
- https://learn-mcp-step-09.hashirattari73.workers.dev/mcp

## What was implemented
- Copied Step 08 into `step-09-generative-ui-mcp-apps/` and renamed Worker to `learn-mcp-step-09`.
- Added MCP Apps widget build pipeline: `widgets/src/*` React widgets bundled by `scripts/build-widgets.mjs` (esbuild) into self-contained HTML, emitted to `src/widgets/generated.ts`.
- Registered 3 MCP App UI resources via `@modelcontextprotocol/ext-apps/server` `registerAppResource`:
  - `ui://stockroom/orders-table.html`
  - `ui://stockroom/sales-chart.html`
  - `ui://stockroom/order-form.html`
- Linked tools to widgets with `registerAppTool` and `_meta.ui.resourceUri`:
  - `list_orders` → Orders table widget
  - `get_sales_summary` → Sales chart widget (includes `groupBy` in structured content)
  - `create_order` → Order form widget; when called without `customerId/items`, returns tenant-scoped form data (`customers`, `products`) and the widget submits `create_order` through `app.callServerTool`.
- Preserved Step 08 behavior: OAuth, tenant resolution from verified token, RLS/tenant DB scoping, semantic search, company/member tools, admin checks, text+structured responses.
- Added widget tests (`tests/widgets.test.ts`) for UI metadata, resources/list, resources/read, and widget content markers.

## Resources (Step 09 only)
- Cloudflare Worker: `learn-mcp-step-09`
- Neon branch: `step-09` (`br-cool-haze-be8ms2rl`) forked from Step 08 branch `br-broad-pine-be6ecmpe` (project `patient-surf-87080873`).
- Hyperdrive: `7baa237563884a769d1712f7d9f61b77`
- D1: `learn-mcp-step-09-auth` (`67f1bd27-0c24-4a0b-b091-4a3c9b68da41`)
- KV: `28dd0510a07c4edfbeaa44be889eb48d`

## Verification
- `npm run typecheck` — PASS (wrangler types + server tsc + widgets tsc).
- `npm test` — PASS (12 files, 38 passed, 9 skipped, 47 total). Widget tests: 3 passed.
- `npm run build:widgets` — PASS (3 self-contained HTML bundles).
- `npm run deploy` — PASS. Worker `learn-mcp-step-09`, version `6f9032ff-545d-479e-a3be-604d93dbd546`, URL `https://learn-mcp-step-09.hashirattari73.workers.dev`.
- Smoke: `GET /` 200, `GET /.well-known/oauth-protected-resource` 200, `POST /mcp` 401 (unauth), `OPTIONS /mcp` 204.
- D1 auth schema applied to Step 09 isolated D1 via Better Auth `getMigrations/compileMigrations` SQL (37 statements, 15 tables). Root cause of initial 1101 on well-known: missing D1 auth tables; fixed by applying schema. Debug catch removed before final deploy.

## Known limits / not tested
- Claude Desktop/web and ChatGPT MCP Apps widget rendering NOT TESTED in this environment (no interactive client session). Manual verification required: connect `https://learn-mcp-step-09.hashirattari73.workers.dev/mcp`, complete OAuth, confirm tools/widgets render (OrdersTable, SalesChart, OrderForm), test widget `callServerTool` for `create_order`, capture screenshots.
- Widget bundles are self-contained and include React/ext-apps (~846KB each uncompressed HTML); they avoid CDN dependencies in sandboxed iframe but are larger than minimal vanilla widgets.

## Security / tenant isolation
- Tenant identity comes from verified auth + membership lookup on every request; tools/widgets do not accept org/user IDs for tenant selection.
- Widget-initiated `callServerTool` goes through host MCP request path; server re-resolves tenant per request.
- RLS, admin checks, and existing Step 07/08 protections unchanged.
- No secrets committed; `.dev.vars.example` only.

## Known limits / not tested
- Claude Desktop/web and ChatGPT MCP Apps rendering not verified from this environment. Mark as NOT TESTED until manually verified with screenshots.
- Widget bundles are self-contained and include React/ext-apps; they are larger than minimal vanilla widgets but avoid CDN dependencies in sandboxed iframe.
