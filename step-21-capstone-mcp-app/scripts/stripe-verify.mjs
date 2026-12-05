#!/usr/bin/env node
/**
 * Verifies the configured Stripe prices are the exact monthly Stockroom plans.
 *
 * Usage:
 *   STRIPE_SECRET_KEY=sk_test_... STRIPE_PRICE_STARTER=price_... \
 *   STRIPE_PRICE_GROWTH=price_... STRIPE_PRICE_BUSINESS=price_... \
 *   node scripts/stripe-verify.mjs
 *
 * Checks: each price exists, is USD, recurs monthly (never yearly), and has the
 * exact expected amount. Prints PASS/FAIL per plan; never prints the secret key.
 */
const KEY = process.env.STRIPE_SECRET_KEY;
if (!KEY) {
  console.error("Missing STRIPE_SECRET_KEY.");
  process.exit(1);
}
const EXPECTED = [
  { plan: "starter", env: "STRIPE_PRICE_STARTER", amount: 1900 },
  { plan: "growth", env: "STRIPE_PRICE_GROWTH", amount: 4900 },
  { plan: "business", env: "STRIPE_PRICE_BUSINESS", amount: 9900 },
];

async function stripe(path) {
  const res = await fetch(`https://api.stripe.com/v1${path}`, { headers: { Authorization: `Bearer ${KEY}` } });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error?.message || `Stripe error ${res.status}`);
  return json;
}

let failed = 0;
for (const e of EXPECTED) {
  const id = process.env[e.env];
  if (!id) { console.log(`FAIL ${e.plan}: ${e.env} is not set`); failed++; continue; }
  try {
    const price = await stripe(`/prices/${encodeURIComponent(id)}`);
    const problems = [];
    if (price.currency !== "usd") problems.push(`currency=${price.currency}`);
    if (price.recurring?.interval !== "month") problems.push(`interval=${price.recurring?.interval ?? "none"}`);
    if (price.unit_amount !== e.amount) problems.push(`amount=${price.unit_amount} expected ${e.amount}`);
    if (price.active === false) problems.push("price inactive");
    if (problems.length) { console.log(`FAIL ${e.plan} (${id}): ${problems.join(", ")}`); failed++; }
    else console.log(`PASS ${e.plan}: ${id} = $${price.unit_amount / 100}/month USD recurring`);
  } catch (err) {
    console.log(`FAIL ${e.plan}: ${err.message}`);
    failed++;
  }
}
process.exit(failed ? 1 : 0);
