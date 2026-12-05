# Step 21 Evals

25 realistic stockroom prompts (worker + manager) with the expected tool, widget and authorization level: `prompts.json`.

## Files

- `prompts.json` - the 25-prompt dataset.
- `step21-local-results.md` - actual local intent-selection results (25/25 PASS via `tests/phase6-intent-eval.test.ts`).
- `results-claude.md` - manual Claude / Claude Desktop pass. **BLOCKED** in this environment.
- `results-chatgpt.md` - manual ChatGPT pass. **BLOCKED** in this environment.
- `results-claude-api.md` - automated Claude API run. **NOT RUN** (no API key or MCP bearer token here).

## Run locally (no host needed)

```bash
npx vitest run tests/phase6-intent-eval.test.ts
```

## Run automated evals against a deployed server

```bash
# in .dev.vars or env:
# ANTHROPIC_API_KEY=...
# MCP_SERVER_URL=https://<step-21-worker>.workers.dev/mcp
# MCP_SERVER_AUTH_TOKEN=<Bearer token for authenticated MCP access>
npm run evals
```

The script writes `evals/results-claude-api.json` and `evals/results-claude-api.md`.

## Manual eval pass

Connect the deployed MCP server in Claude/Claude Desktop and ChatGPT, then run each prompt and record PASS/FAIL for the expected tool and widget in the per-client result files. Mark any client limitation honestly; never mark a host run passed without executing it.
