# Step 17 Evals

This folder contains the Step 17 eval set: 30 realistic sales-manager/staff prompts with expected tool, arguments, and widget.

## Files

- `prompts.json` — 30 eval prompts.
- `run-evals.mjs` (in `../scripts/`) — automated Claude API eval runner via MCP connector.
- `results-claude-api.md` — automated Claude API run results (NOT RUN in this environment; no API key/token).
- `results-claude.md` — manual Claude/Claude Desktop pass (BLOCKED in this environment).
- `results-chatgpt.md` — manual ChatGPT pass (BLOCKED in this environment).

## Run automated evals

```bash
# in .dev.vars or env:
# ANTHROPIC_API_KEY=...
# MCP_SERVER_URL=https://learn-mcp-step-17.hashirattari73.workers.dev/mcp
# MCP_SERVER_AUTH_TOKEN=<Bearer token for authenticated MCP access>
npm run evals
```

The script writes `evals/results-claude-api.json` and `evals/results-claude-api.md`.

## Manual eval pass

Run each prompt in Claude/Claude Desktop and ChatGPT with the deployed MCP server connected. Record PASS/FAIL for expected tool and widget behavior in the per-client result files. Mark any client-extension limitation honestly.