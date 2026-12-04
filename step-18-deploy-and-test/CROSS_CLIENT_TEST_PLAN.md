# Step 18 Cross-Client Manual Test Plan

Server: `https://learn-mcp-step-18.hashirattari73.workers.dev/mcp` (production)  
Staging: `https://learn-mcp-step-18-staging.hashirattari73.workers.dev/mcp` (when deployed)

Run each check in **claude.ai / Claude Desktop** and **ChatGPT** (custom MCP server). Record PASS/FAIL, notes, and screenshot evidence.

## Setup
- [ ] Connect server via OAuth in Claude.
- [ ] Connect server via OAuth in ChatGPT.
- [ ] Confirm unauthenticated `/mcp` is rejected (401) outside client flow.

## Core tools
| # | Tool / Scenario | Claude | ChatGPT | Notes |
|---|---|---:|---:|---|
| 1 | `describe_schema` | ☐ | ☐ | |
| 2 | `answer_business_question` (named question) | ☐ | ☐ | |
| 3 | `compare_designs` | ☐ | ☐ | |
| 4 | `list_orders` renders orders table widget | ☐ | ☐ | |
| 5 | `get_sales_summary` by month renders sales chart | ☐ | ☐ | |
| 6 | `create_order` with no args shows order form widget | ☐ | ☐ | |
| 7 | `add_to_draft` / `view_draft` / `clear_draft` / `submit_draft` | ☐ | ☐ | |
| 8 | `bulk_import_orders` + `get_import_status` | ☐ | ☐ | |
| 9 | `search_sales_policy` returns cited passage or abstains | ☐ | ☐ | |
| 10 | `find_products` semantic search | ☐ | ☐ | |
| 11 | `add_policy_document` (admin) | ☐ | ☐ | |
| 12 | `list_my_companies` / `get_company_settings` | ☐ | ☐ | |
| 13 | `update_company_settings` / `update_company_playbook` (admin) | ☐ | ☐ | |
| 14 | `invite_member` / `remove_member` (admin, destructive) | ☐ | ☐ | |
| 15 | `generate_sales_report` / `start_sales_report` | ☐ | ☐ | |
| 16 | `get_report_status` / `approve_report` | ☐ | ☐ | |
| 17 | `tasks_get` / `tasks_cancel` / `tasks_update` | ☐ | ☐ | |
| 18 | `order_created` / `threshold_reached` (admin) | ☐ | ☐ | |
| 19 | `event_subscribe` / `event_unsubscribe` | ☐ | ☐ | |
| 20 | `list_recent_events` / `list_event_subscriptions` | ☐ | ☐ | |

## Security / behavior checks
- [ ] Untrusted data is labeled as data-not-instructions in tool results.
- [ ] Destructive/admin tools are properly gated/annotated.
- [ ] Cross-tenant data is not accessible.
- [ ] Errors are safe (no secrets/SQL/internal leaks).

## Observability
- [ ] Trigger tool calls and confirm `tool_call` structured logs appear in Cloudflare Workers Logs.
- [ ] Check Metrics/Traces in Cloudflare dashboard.

## Evidence
- [ ] `claude.png` (production cross-client pass)
- [ ] `chatgpt.png` (production cross-client pass)
- [ ] Notes in `NOTES.md` with date, client versions if known, and any BLOCKED/FAIL items.
## Verification status (2026-12-03)

- **Automated smoke (prod/staging):** PASS - `/`, `/api/auth/ok`, oauth metadata 200; unauth `POST /mcp` 401 with `WWW-Authenticate`.
- **Authenticated MCP E2E:** BLOCKED - no interactive OAuth client/session in environment.
- **Claude cross-client manual pass:** BLOCKED - requires interactive authenticated Claude session.
- **ChatGPT cross-client manual pass:** BLOCKED - requires interactive authenticated ChatGPT session.
- **Evidence:** See `STEP18_FINAL_VERIFICATION_REPORT.md`.
