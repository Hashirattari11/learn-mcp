import type { McpServer } from "@modelcontextprotocol/server";
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import { untrustedDataBlock } from "./security";
import type { DbEnv } from "./db/pg-client";
import { isAdmin, type TenantContext } from "./tenant";
import { createUpgradeCheckoutSession, getPlanUsage, type BillingDbEnv } from "./billing";
import { WIDGET_URIS } from "./widgets";

type ToolResponse = { content: Array<{ type: "text"; text: string }>; structuredContent?: Record<string, unknown>; isError?: boolean; _meta?: Record<string, unknown> };
function ok(summary: string, data: Record<string, unknown>, meta?: Record<string, unknown>): ToolResponse {
  const payload = data.result !== undefined ? data.result : data;
  return { content: [{ type: "text", text: `${summary}\n${untrustedDataBlock("result", payload)}` }], structuredContent: data, ...(meta ? { _meta: meta } : {}) };
}
function fail(message: string, data?: Record<string, unknown>): ToolResponse {
  return { content: [{ type: "text", text: message }], structuredContent: data, isError: true };
}

export function registerBillingTools(server: McpServer, ctx: TenantContext, env: DbEnv): void {
  const benv = env as BillingDbEnv;

  registerAppTool(
    server,
    "get_my_plan",
    {
      title: "Get my plan and usage",
      description: "Show the signed-in company's current billing plan, subscription status, monthly tool-call usage, allowance, remaining usage, billing period, upgrade eligibility, and an upgrade link when applicable. Tenant-scoped and authenticated. Use this when the user asks about plan, billing, usage, limits, or upgrades.",
      inputSchema: {},
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      _meta: { ui: { resourceUri: WIDGET_URIS.planUsage } },
    },
    async () => {
      try {
        const usage = await getPlanUsage(benv, ctx);
        const summary = `Plan: ${usage.label} (${usage.plan}). Usage: ${usage.used}/${usage.limit} this period (${usage.periodKey}). Remaining: ${usage.remaining}.`;
        return ok(summary, {
          title: "Plan and usage",
          subtitle: `${usage.label} ? ${usage.status}`,
          plan: usage.plan,
          label: usage.label,
          status: usage.status,
          monthlyUsage: usage.used,
          monthlyAllowance: usage.limit,
          remaining: usage.remaining,
          billingPeriod: usage.periodKey,
          resetAt: usage.resetAt,
          upgradeEligible: usage.canUpgrade,
          upgradeUrl: usage.canUpgrade ? usage.upgradeUrl : null,
          features: usage.features,
          priceUsd: usage.priceUsd,
          result: usage,
        });
      } catch (error) {
        return fail("Could not load plan information.");
      }
    },
  );

  server.registerTool(
    "upgrade_plan",
    {
      title: "Upgrade plan (Stripe Checkout)",
      description: "Create a Stripe Checkout session for upgrading the signed-in company's plan. Only company owners/admins may initiate upgrades. Returns a Stripe-hosted Checkout URL (open outside chat). No card details are collected in chat. The plan changes only after Stripe webhook confirms payment/subscription.",
      inputSchema: {
        plan: z.enum(["starter", "growth", "business"]).describe("Target paid plan (monthly subscription)."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      outputSchema: { result: z.record(z.string(), z.unknown()) },
    },
    async ({ plan }) => {
      if (!isAdmin(ctx)) {
        return fail("Only a company owner or admin can initiate a plan upgrade.", { error: "forbidden", upgradeEligible: false });
      }
      try {
        const session = await createUpgradeCheckoutSession(benv, ctx, plan);
        // URL-mode elicitation style response + plain link fallback.
        return ok("Open the Stripe Checkout link to complete upgrade. Plan changes only after verified Stripe webhook confirmation.", {
          kind: "input_required",
          mode: "url",
          action: "open_checkout",
          message: "Open Stripe Checkout to upgrade your plan. Payment happens on Stripe's hosted page; no card details are collected in chat.",
          url: session.url,
          checkoutUrl: session.url,
          sessionId: session.sessionId,
          plan,
          result: { checkoutUrl: session.url, sessionId: session.sessionId, plan, next: "complete_checkout_then_wait_for_webhook" },
        });
      } catch (error) {
        const msg = error instanceof Error ? error.message : "";
        if (msg === "FORBIDDEN_UPGRADE") return fail("Only a company owner or admin can initiate a plan upgrade.", { error: "forbidden" });
        if (msg === "STRIPE_NOT_CONFIGURED" || msg === "STRIPE_PRICE_NOT_CONFIGURED") return fail("Billing is not configured on this server. Contact the administrator.", { error: "billing_not_configured" });
        return fail("Could not create a Stripe Checkout session. Please try again.");
      }
    },
  );
}
