# STEP21 Implementation Plan (Audit/Planning Only)

Date: 2026-12-04  
Status: **No implementation started** (audit only). Do not modify Steps 03â€“20.

## Planning basis (confirmed)
- Official requirements: `step-21-capstone-mcp-app/README.md`.
- Constraints: root `AGENTS.md` (central Better Auth, tenant isolation, no cross-step imports, one Neon branch per step, no second permanent auth system, no `nodejs_compat`/no deprecated MCP Agent patterns).
- Starting baseline: copy Step 20 code into Step 21 as skeleton, then remove sales-specific code (per README prompt 1/3).

## Recommended product scope (confirmed default)
- Product: **Stockroom Inventory** (default). Domain: products, stock levels/movements, suppliers, purchase orders.
- Core rows: all required.
- Extras: **select >=2** based on client need; justify selected and non-selected in NOTES.md. Recommended low-risk local extras (decision pending): **Fast KV cache** + **Per-company settings** (if treated as isolation/supporting) are not table extras; actual table extras to consider: **Reference data + starter prompts** and **Consistent per-user state (PO draft DO)**, or **Skills** / **Search by meaning** depending on need. Final selection must be explicit.

## Phase 0 â€” Scaffold & guardrails (local)
1. **Objective:** Create Step 21 working skeleton from Step 20 without breaking prior steps.
2. **Features:** Copy Step 20 source/config/tests/widgets/scripts/db patterns into `step-21-capstone-mcp-app/` (exclude README/NOTES/node_modules/.wrangler/dist/.dev.vars/generated temp). Rename worker/package to `learn-mcp-step-21`/`stockroom-inventory-step-21`. Keep auth/widget/test/observability setup.
3. **Files/modules:** `package.json`, `wrangler.jsonc`, `src/index.ts`, `src/server.ts`, `src/auth.ts`, `src/widgets.ts`, scripts, tsconfig, vitest config, `.dev.vars.example`.
4. **Dependencies:** Step 20 folder only (copy). No imports from other step folders.
5. **Security:** No secrets copied; keep `.dev.vars.example` only. Preserve central auth.
6. **Tests/acceptance:** `npm install`, `npm run build:widgets`, `npm run typecheck`, `npm test`, `npx wrangler deploy --dry-run` pass after rename/skeleton cleanup.
7. **Deliverables:** Bootable Step 21 skeleton.
8. **Blockers:** none local.

## Phase 1 â€” Domain model & tenant foundation (local code, remote DB blocked)
1. **Objective:** Define Stockroom Inventory data model (3NF) and tenant-scoped access.
2. **Features:** New Neon migrations for companies/users linkage reuse + inventory tables (`products`, `suppliers`, `warehouses/locations` if needed, `stock_movements`, `purchase_orders`, `purchase_order_items`, `supplier_terms/catalog docs` if search extra). RLS `ENABLE+FORCE` on tenant tables. Seed two sample companies + sample data. Per-company settings (minimal) with tenant-scoped keys.
3. **Files/modules:** `db/migrations/*` (new Step 21 baseline/additive), `src/db/pg-client.ts`, `src/tenant.ts`, `src/*-tools` domain queries, `src/policy-data.ts`.
4. **Dependencies:** Phase 0.
5. **Security:** Every row has `org_id`; all access via tenant context from verified token; no tool input org/user IDs; membership/role recheck before consequential actions.
6. **Tests/acceptance:** migration SQL review; unit tests for tenant resolution/role checks; cross-tenant isolation tests for new tables.
7. **Deliverables:** 3NF schema, seed, tenant-safe DB helpers.
8. **Blockers:** real Neon project/branch creation/apply blocked by quota/approval.

## Phase 2 â€” Core MCP tools (inventory domain)
1. **Objective:** Implement Core C1/C2/C3/C4 tool surface.
2. **Features:** Tools for products, stock levels, suppliers, purchase orders (create/list/get/update status/receive where appropriate), with annotations, pagination, recoverable errors. Remove sales-specific tools/prompts/resources/widgets. Keep `/mcp` stateless handler.
3. **Files/modules:** `src/business-tools.ts` (or split into `product-tools.ts`, `stock-tools.ts`, `supplier-tools.ts`, `purchase-order-tools.ts`), `src/server.ts`, `src/index.ts`, `src/company-tools.ts`.
4. **Dependencies:** Phase 1.
5. **Security:** least-privilege annotations; destructive actions require confirmation; no SQL/secret leakage; tenant-scoped queries only.
6. **Tests/acceptance:** tool schema/behavior tests; tenant isolation tests; error-path tests.
7. **Deliverables:** working inventory MCP toolset.
8. **Blockers:** none local.

## Phase 3 â€” Core screens / generative UI
1. **Objective:** Implement Core C5.
2. **Features:** Widgets: stock table, reorder form, purchase-order card, KPI dashboard. Tool/widget descriptions tuned for intent selection. Register resources in `widgets.ts`.
3. **Files/modules:** `widgets/src/*.tsx`, `src/widgets.ts`, `scripts/build-widgets.mjs`, widget-serving handlers/tools.
4. **Dependencies:** Phase 2.
5. **Security:** no secrets in UI payloads; tenant-scoped data only; XSS-safe rendering.
6. **Tests/acceptance:** `build:widgets` passes; widget resource tests; manual eval prompts for screen selection (local where possible).
7. **Deliverables:** 4 core screens.
8. **Blockers:** live Claude/ChatGPT screenshot proof blocked.

## Phase 4 â€” Security hardening & observability
1. **Objective:** Satisfy Core C6/C7.
2. **Features:** SECURITY.md threat model + test per risk; token audience checks; elicitation/requestState confirmations before destructive actions; injection test on supplier/order notes; structured logs/traces; rate limits.
3. **Files/modules:** `SECURITY.md`, `src/security.ts`, `src/auth.ts`, `src/observability.ts`, tests.
4. **Dependencies:** Phases 2-3.
5. **Security:** explicit threat model; no trust of tool text as instructions; injection fixtures; least privilege.
6. **Tests/acceptance:** security tests pass; injection test proves notes treated as data; audience/tenant negative tests.
7. **Deliverables:** security package + observability.
8. **Blockers:** real token audience env config on deployed service blocked.

## Phase 5 â€” Choose and implement >=2 extras (decision required)
1. **Objective:** Implement only extras justified by client need.
2. **Features (candidate bundles):**
   - **Bundle A (low infra):** Reference data + starter prompts; Consistent per-user state (PO draft DO). 
   - **Bundle B:** Search by meaning (pgvector) + KV cache.
   - **Bundle C:** Queues import + Workflow/Tasks long-running report.
   - **Bundle D:** Skills + Events.
   - Billing/Directory/SSO/Enterprise tier only if real need and constraints accepted.
3. **Files/modules:** depends on chosen extras (e.g. `src/skills.ts`, `src/durable-objects.ts`, `src/import-tools.ts`, `src/search-tools.ts`, `src/events*.ts`, `src/workflows.ts`, `src/tasks.ts`, `src/billing*`).
4. **Dependencies:** Phases 1-4; extra-specific deps.
5. **Security:** per-company scoping for skills/cache/state/messages/runs/events; billing/SSO constraints if chosen.
6. **Tests/acceptance:** per-extra tests + fallback behavior where extension unsupported.
7. **Deliverables:** >=2 extras implemented + NOTES justifications for chosen and non-chosen.
8. **Blockers:** search needs Workers AI/Neon; queue/workflow/tasks need Cloudflare bindings; SSO needs IdP; billing live E2E deferred.

## Phase 6 â€” Evals, CI/CD, release, docs
1. **Objective:** Satisfy C7/C8/C9 and handover requirements.
2. **Features:** 25-prompt eval set (worker+manager) with expected tools/screens; CI workflow; staging/prod wrangler envs; release checklist + rollback; NOTES.md, CLIENT.md, SECURITY.md, DISTRIBUTION.md (if chosen), demo script, pricing.
3. **Files/modules:** `evals/`, `.github/workflows/*` (if used), `wrangler.jsonc`, `NOTES.md`, `CLIENT.md`, `SECURITY.md`, `DISTRIBUTION.md`.
4. **Dependencies:** prior phases.
5. **Security:** no secrets in CI; env separation; test-mode Stripe only.
6. **Tests/acceptance:** CI passes local/static checks; eval script runnable locally where possible; docs complete.
7. **Deliverables:** handover package.
8. **Blockers:** real CI secrets/deploy targets/live eval runs.

## Phase 7 â€” Deploy, client validation, submission (external/human)
1. **Objective:** Complete submission checklist.
2. **Features:** provision isolated Step 21 D1/Neon/KV/Hyperdrive/Queue/Workflow/DO/Worker; deploy staging/prod; run cross-client evals (Claude/ChatGPT); capture screenshots; record demo/defense; complete CLIENT.md acceptance tests with real/classmate client; tag `step-21-done`.
3. **Files/modules:** NOTES/CLIENT evidence updates only.
4. **Dependencies:** all prior phases + external approvals/accounts.
5. **Security:** test-mode Stripe only; least-privilege tokens; no prod secrets on local build machine beyond approved setup.
6. **Tests/acceptance:** live `/mcp` works; 2+ companies isolated; 3+ screens in Claude and ChatGPT; 25-prompt eval recorded; checklist complete.
7. **Deliverables:** deployed app + evidence.
8. **Blockers:** Cloudflare quota/Neon provisioning, deploy approval, real Claude/ChatGPT access, human demo/client interview/tag/push.

## Status update
- Phases 0-9B: implemented/hardened with gaps.
- Final verification (verification-only): PARTIALLY VERIFIED — BLOCKED.
- Handover docs completed: NOTES.md, CLIENT.md, DISTRIBUTION.md created (documentation only, no live URLs/secrets). Production remains NOT READY due external runtime verification blockers.

## Recommended starting phase
Phases 0â€“7 are complete locally. Next recommended: **Phase 8 (analytics/admin/AI extras + CI/CD + deployment + live MCP host evals)** after approval. Before Phase 8, make an explicit extra-selection decision (minimum 2) and record justification.

## Complexity estimate
- **Overall:** High.
- **Local code/docs:** Medium-High (domain rebuild + 4 widgets + tests + docs).
- **Full submission-ready:** High due to external infra, multi-client evals, screenshots, demo/defense, and client validation.
---

## UI/UX Product Direction Addendum (planned; not implemented)

Reference: user-provided Stripe Dashboard Product Catalog screenshot (layout/IA quality reference only). Do not copy Stripe branding or Stripe-specific business functionality.

### Product direction
Stockroom Inventory must be a complete, professional, usable SaaS application (public site + authenticated app + MCP server). MCP Apps/widgets are genuine product components, not disconnected demos. No fake production data, no dead buttons/routes.

### Updated architecture (planned)
- **Public web surface (unauthenticated):** landing page (`/`) with hero, value prop, product previews/screenshots, features, inventory/purchasing/AI/security/multi-company sections, pricing, FAQ, sign-in/get-started CTA, footer.
- **Authenticated app shell:** `/app/*` behind Better Auth session + org membership; persistent left sidebar + top bar + main content.
- **Domain/API layer:** inventory domain services (products, stock, movements, suppliers, POs, reorder, analytics) as validated server functions used by both web routes and MCP tools (shared business logic; no duplication).
- **MCP layer:** `/mcp` endpoint with tools/resources/widgets; widget UI components reuse same design system/components where practical.
- **Data layer:** Neon Postgres (3NF, RLS/FORCE RLS, org_id boundary), D1 auth, KV cache (optional extra), DO/Queue/Workflow where justified.
- **Auth/tenancy:** central Better Auth shared sessions; org resolved from verified session only; role checks (staff/manager/admin as defined) before consequential actions.

### Updated page / route map (planned)
#### Public
- `/` â€” Landing (hero, previews, features, benefits, AI, security/multi-company, pricing, FAQ, footer, sign-in/get-started)
- `/sign-in` â€” auth
- `/get-started` â€” signup/onboarding (if supported)
- `/help` (only if real)

#### Authenticated app (all tenant-scoped)
- `/app/dashboard` â€” Main dashboard
- `/app/inventory/products` â€” Products list
- `/app/inventory/products/new` â€” Create product
- `/app/inventory/products/:productId` â€” Product details/edit
- `/app/inventory/stock-levels` â€” Stock levels
- `/app/inventory/movements` â€” Stock movements/history/adjustments
- `/app/inventory/low-stock` â€” Low stock / reorder candidates
- `/app/inventory/categories` â€” Categories (only if category model implemented)
- `/app/purchasing/suppliers` â€” Suppliers list
- `/app/purchasing/suppliers/:supplierId` â€” Supplier details
- `/app/purchasing/purchase-orders` â€” PO list
- `/app/purchasing/purchase-orders/new` â€” Create PO
- `/app/purchasing/purchase-orders/:poId` â€” PO details/status
- `/app/purchasing/reorder` â€” Reorder management
- `/app/analytics/inventory` â€” Inventory analytics
- `/app/analytics/purchasing` â€” Purchasing reports
- `/app/ai/assistant` â€” AI inventory assistant (real MCP/chat integration surface)
- `/app/ai/recommendations` â€” Smart recommendations (only if real logic)
- `/app/admin/team` â€” Team members
- `/app/admin/roles` â€” Roles & permissions
- `/app/admin/settings` â€” Company settings
- `/app/admin/integrations` â€” Integrations (real or explicitly marked future)

*Routes/pages only shipped when functional or explicitly labeled "future/coming soon" with no fake actions.*

### Sidebar IA (planned)
- **Overview:** Dashboard
- **Inventory:** Products, Stock Levels, Stock Movements, Low Stock, Categories
- **Purchasing:** Suppliers, Purchase Orders, Reorder Management
- **Analytics:** Inventory Analytics, Purchasing Reports
- **AI Assistant:** AI Inventory Assistant, Smart Recommendations
- **Administration:** Team Members, Roles & Permissions, Company Settings, Integrations

Top bar: global search, company/workspace switcher, notifications, help/docs, user profile menu, contextual primary action.

### UI implementation phases (after Phase 1; requires approval before coding)
- **Phase 2A â€” Domain APIs/services (prerequisite):** real inventory services + MCP tools backed by Neon/RLS; shared validation/authz/business logic.
- **Phase 2B â€” Design system + app shell:** tokens, shell/sidebar/topbar, breadcrumbs, table/form primitives, cards/badges/dialogs/toasts/skeleton/empty/error states, responsive rules.
- **Phase 2C â€” Public landing page:** hero, CTA, previews, features, pricing, FAQ, footer; separate from `/app`.
- **Phase 2D â€” Authenticated inventory pages:** dashboard/products/stock/movements/low-stock/suppliers/POs/reorder with real DB-backed flows, search/filter/sort/pagination.
- **Phase 2E â€” Analytics/admin/AI pages:** analytics charts/tables, team/roles/settings/integrations, AI assistant/recommendations (real or explicitly marked future).
- **Phase 2F â€” MCP generative UI integration:** 4 core widgets (stock table, reorder form, PO card, KPI dashboard) as genuine components; shared business logic; intent selection.
- **Phase 2G â€” QA/polish/accessibility:** responsive/a11y/keyboard/error/perf pass; screenshots/evals.

### Component plan (planned)
- **Layout:** AppShell, Sidebar, SidebarGroup, Topbar, GlobalSearch, WorkspaceSwitcher, UserMenu, NotificationMenu, PageHeader, Breadcrumbs.
- **Data display:** KpiCard, TrendCard, DataTable, TableToolbar, FilterBar, StatusBadge, EmptyState, ErrorState, SkeletonTable/Card.
- **Forms:** FormField, TextInput, Select, NumberInput, DateRangePicker, Textarea, ConfirmDialog, ToastProvider.
- **Domain:** ProductsTable, ProductForm, StockLevelsTable, StockMovementTable, SupplierTable, SupplierCard, PurchaseOrderTable, PurchaseOrderForm, PurchaseOrderCard, ReorderSuggestionsTable, LowStockList.
- **MCP widgets (shared where possible):** StockTableWidget, ReorderFormWidget, PurchaseOrderCardWidget, KpiDashboardWidget.

### Acceptance criteria (UI/product)
1. Complete public landing page (separate from authenticated app).
2. Professional authenticated dashboard with persistent sidebar navigation.
3. Dedicated pages for implemented Stockroom features.
4. Working search, filters, tables, forms where relevant.
5. Real database-backed information (no fake hardcoded production metrics).
6. Responsive desktop/tablet/mobile layouts.
7. Integrated MCP-generated UI (4 core widgets) using real tenant data.
8. Proper authentication and organization isolation on every page/action.
9. No dead buttons, broken routes, or fake functionality.
10. Clear loading/empty/error/success states and destructive-action confirmations.








## Phase 10A status
- D1 required; free-tier D1 limit blocks staging. No safe config-only fix. KV wired. Hyperdrive/secrets/deploy blocked. See STEP21_PHASE10A_REPORT.md.
