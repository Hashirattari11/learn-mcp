#!/usr/bin/env node
/**
 * Creates (or reuses) the Stockroom monthly Stripe products and prices.
 *
 * Usage (test mode first):
 *   STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-setup.mjs
 *
 * Prints only Price IDs (never the secret key). Monthly recurring prices only;
 * no annual prices are created. Re-running is idempotent: prices are found by
 * lookup_key before anything is created.
 */
const KEY = process.env.STRIPE_SECRET_KEY;
if (!KEY) {
  console.error("Missing STRIPE_SECRET_KEY. Run in Stripe TEST mode first: STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-setup.mjs");
  process.exit(1);
}
if (!KEY.startsWith("sk_test_")) {
  console.warn("WARNING: this does not look like a test-mode key. Live payments must not be activated until the Stripe account is verified and authorized.");
}

const PLANS = [
  { plan: "starter", name: "Stockroom Starter", amount: 1900 },
  { plan: "growth", name: "Stockroom Growth", amount: 4900 },
  { plan: "business", name: "Stockroom Business", amount: 9900 },
];

async function stripe(path, method = "GET", body) {
  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${KEY}`,
      ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}),
    },
    body: body ? body.toString() : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error?.message || `Stripe error ${res.status}`);
  return json;
}

async function findPrice(lookupKey) {
  const q = encodeURIComponent(`lookup_key:'${lookupKey}'`);
  const found = await stripe(`/prices/search?query=${q}&limit=1`);
  return found?.data?.[0] ?? null;
}

const out = [];
for (const p of PLANS) {
  const lookupKey = `stockroom_${p.plan}_monthly`;
  let price = await findPrice(lookupKey);
  if (price) {
    console.log(`${p.plan}: reusing ${price.id} (${price.unit_amount / 100} ${price.currency}/${price.recurring?.interval})`);
  } else {
    const product = await stripe("/products", "POST", new URLSearchParams({ name: p.name, "metadata[plan]": p.plan }));
    price = await stripe("/prices", "POST", new URLSearchParams({
      product: product.id,
      currency: "usd",
      unit_amount: String(p.amount),
      "recurring[interval]": "month",
      lookup_key: lookupKey,
      nickname: `${p.name} monthly`,
      "metadata[plan]": p.plan,
    }));
    console.log(`${p.plan}: created ${price.id} (${p.amount / 100} USD/month)`);
  }
  out.push(`STRIPE_PRICE_${p.plan.toUpperCase()}=${price.id}`);
}

console.log("\nSet these as Worker secrets (never commit them):");
for (const line of out) console.log(line);
console.log("\nThen add the webhook endpoint in Stripe (test mode):");
console.log("  URL: https://<your-worker-host>/api/stripe/webhook");
console.log("  Events: checkout.session.completed, checkout.session.async_payment_succeeded,");
console.log("          checkout.session.async_payment_failed, checkout.session.expired,");
console.log("          customer.subscription.created, customer.subscription.updated,");
console.log("          customer.subscription.deleted, invoice.paid, invoice.payment_failed");
console.log("Copy the endpoint signing secret into STRIPE_WEBHOOK_SECRET.");
