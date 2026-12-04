# Observability — Step 17

This server emits structured logs for every MCP tool call and enables Cloudflare Workers observability. Use this guide when something breaks.

## Where to look

| Signal | Where | What to look for |
|---|---|---|
| Tool call logs | Cloudflare Dashboard → Workers & Pages → `learn-mcp-step-17` → Logs / Workers Logs | JSON lines with `event:"tool_call"`, `tool`, `userId`, `orgId`, `durationMs`, `ok`, `errorType`, `ts` |
| Request/errors/CPU | Cloudflare Dashboard → Workers & Pages → `learn-mcp-step-17` → Metrics | Request volume, error rate, CPU time, p95 latency spikes |
| Traces | Cloudflare Dashboard → Workers & Pages → `learn-mcp-step-17` → Traces | End-to-end request path; filter by failing request/time window |
| Queue failures | Cloudflare Dashboard → Queues → `step17-order-events` / DLQ | Retry count, DLQ messages, consumer errors |
| Workflow status | Cloudflare Dashboard → Workflows → `generate_sales_report_step17` | Instance status, step failures, waiting/errored runs |
| D1 auth issues | Cloudflare Dashboard → D1 → `learn-mcp-step-17-auth` | Query errors (avoid logging secrets) |
| Neon/Postgres | Neon console/logs for branch `step-17` | SQL errors, slow queries, RLS/permission failures |

## Structured tool log shape

Every tool call emits one JSON line:

```json
{
  "event": "tool_call",
  "tool": "list_orders",
  "userId": "user_...",
  "orgId": "org_...",
  "durationMs": 42,
  "ok": true,
  "ts": "2026-12-03T12:00:00.000Z"
}
```

On failure, `ok` is `false` and `errorType` contains a safe error class/name (never secrets, never full personal data).

## Debugging playbook

1. **Client reports failure:** find the request time window in Metrics, then open Workers Logs and filter by `tool_call` and `ok:false`.
2. **Slow tool:** sort/filter logs by `durationMs`; inspect traces for DB/queue/workflow spans.
3. **Auth problem:** confirm 401 has `WWW-Authenticate` resource_metadata; check Better Auth/D1 logs; never log raw tokens.
4. **Cross-tenant suspicion:** confirm `orgId` in logs matches expected tenant; run isolation tests; verify RLS (`app.tenant_id`) and tenant resolver.
5. **Queue/workflow issue:** check queue retries/DLQ and workflow instance status; correlate by timestamp and tool/user/org IDs.

## Safety rules

- Never log secrets, raw Authorization headers, tokens, passwords, or connection strings.
- Never log full personal data; prefer IDs and safe error types.
- Keep logs structured (JSON) so they can be searched and counted.