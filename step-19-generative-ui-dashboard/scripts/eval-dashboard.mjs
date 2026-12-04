#!/usr/bin/env node
/**
 * Step 19 dashboard eval script.
 * Reads evals/prompts.json (20 realistic prompts with expected tool and widget).
 * Without live MCP credentials, prints the evaluation checklist.
 * With MCP_SERVER_URL and MCP_SERVER_AUTH_TOKEN and ANTHROPIC_API_KEY, can be extended to run via API.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const prompts = JSON.parse(fs.readFileSync(path.join(root, 'evals', 'prompts.json'), 'utf8'));
console.log('Step 19 Dashboard Evaluation Checklist');
console.log('=====================================');
console.log('Prompts:', prompts.length);
for (const p of prompts) {
  console.log(`${p.id} [${p.intent}] expectedTool=${p.expectedTool} expectedWidget=${p.expectedWidget ?? 'none'}`);
  console.log(`  prompt: ${p.prompt}`);
}
const hasCreds = process.env.ANTHROPIC_API_KEY && (process.env.MCP_SERVER_URL || process.env.MCP_RESOURCE_URL);
if (!hasCreds) {
  console.log('\nNo live eval credentials detected. Run manually in Claude/ChatGPT and record results in evals/results-claude.md and evals/results-chatgpt.md.');
  process.exit(0);
}
console.log('\nLive credentials detected - use scripts/run-evals.mjs or extend this script for automated execution.');
