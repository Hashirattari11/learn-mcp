#!/usr/bin/env node
/**
 * Step 17 eval runner.
 * Sends eval prompts to Claude API with the staging MCP server attached via MCP connector.
 * Requires: ANTHROPIC_API_KEY, MCP_SERVER_URL, MCP_SERVER_AUTH_TOKEN (Bearer token) in env or .dev.vars.
 * Writes evals/results-claude-api.json and evals/results-claude-api.md.
 *
 * NOTE: Running this costs API usage. Authenticated MCP connector access depends on your token/setup.
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const promptsPath = path.join(root, "evals", "prompts.json");
const outJson = path.join(root, "evals", "results-claude-api.json");
const outMd = path.join(root, "evals", "results-claude-api.md");

const apiKey = process.env.ANTHROPIC_API_KEY;
const mcpUrl = process.env.MCP_SERVER_URL || process.env.MCP_RESOURCE_URL;
const mcpToken = process.env.MCP_SERVER_AUTH_TOKEN;

if (!apiKey || !mcpUrl) {
  console.error("Missing ANTHROPIC_API_KEY or MCP_SERVER_URL/MCP_RESOURCE_URL. See evals/README.md.");
  process.exit(2);
}

const prompts = JSON.parse(fs.readFileSync(promptsPath, "utf8"));
const results = [];

for (const p of prompts) {
  const body = {
    model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5",
    max_tokens: 1024,
    messages: [{ role: "user", content: p.prompt }],
    mcp_servers: [
      {
        type: "url",
        url: mcpUrl,
        name: "stockroom-step17",
        ...(mcpToken ? { authorization_token: mcpToken } : {}),
      },
    ],
  };

  let pass = false;
  let calledTool = null;
  let error = null;
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-beta": "mcp-client-2025-04-04",
      },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json?.error?.message || JSON.stringify(json).slice(0, 300));
    const content = Array.isArray(json.content) ? json.content : [];
    const toolUse = content.find((c) => c.type === "tool_use" || c.type === "mcp_tool_use");
    calledTool = toolUse?.name || null;
    pass = calledTool === p.expectedTool;
    results.push({ id: p.id, prompt: p.prompt, expectedTool: p.expectedTool, calledTool, pass, error: null });
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
    results.push({ id: p.id, prompt: p.prompt, expectedTool: p.expectedTool, calledTool, pass: false, error });
  }
  console.log(`${p.id} ${pass ? "PASS" : "FAIL"} expected=${p.expectedTool} called=${calledTool || "-"}`);
}

fs.writeFileSync(outJson, JSON.stringify({ generatedAt: new Date().toISOString(), mcpUrl, results }, null, 2));
const lines = [
  "# Claude API Eval Results",
  "",
  `Generated: ${new Date().toISOString()}`,
  "",
  "| ID | Expected | Called | Pass | Error |",
  "|---|---|---|---:|---|",
  ...results.map((r) => `| ${r.id} | ${r.expectedTool} | ${r.calledTool || "-"} | ${r.pass ? "PASS" : "FAIL"} | ${r.error ? r.error.replace(/\|/g, "/") : ""} |`),
  "",
  `**Total:** ${results.filter((r) => r.pass).length}/${results.length} PASS`,
];
fs.writeFileSync(outMd, lines.join("\n"));
console.log(`Wrote ${outJson} and ${outMd}`);
