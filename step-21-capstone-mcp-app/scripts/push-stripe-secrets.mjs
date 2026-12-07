#!/usr/bin/env node
/**
 * Pushes the Stripe values from .dev.vars to the staging Worker as secrets.
 * Values are never printed. Empty entries are skipped.
 *
 * Usage:
 *   1. Fill STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET and STRIPE_PRICE_* in .dev.vars
 *      (run `npm run stripe:setup` first to create the monthly prices).
 *   2. npm run stripe:push-secrets
 */
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

const file = ".dev.vars";
if (!existsSync(file)) {
  console.error("Missing .dev.vars");
  process.exit(1);
}

const vars = {};
for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) continue;
  const eq = trimmed.indexOf("=");
  if (eq === -1) continue;
  vars[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
}

const names = ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_STARTER", "STRIPE_PRICE_GROWTH", "STRIPE_PRICE_BUSINESS"];
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
let pushed = 0;
for (const name of names) {
  const value = vars[name];
  if (!value) {
    console.log(`skip ${name} (empty in .dev.vars)`);
    continue;
  }
  const res = spawnSync(npx, ["wrangler", "secret", "put", name, "--env", "staging", "--config", "wrangler.jsonc"], {
    input: value,
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  if (res.status === 0) {
    console.log(`set ${name}`);
    pushed++;
  } else {
    console.error(`failed to set ${name} (wrangler exit ${res.status})`);
  }
}
console.log(`done: ${pushed} secret(s) pushed to staging`);
