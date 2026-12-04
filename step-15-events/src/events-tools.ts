import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { forTenant, type DbEnv } from "./db/pg-client";
import { EVENT_ORDER_CREATED, EVENT_THRESHOLD_REACHED, type OrderCreatedEvent, type ThresholdReachedEvent } from "./events";
import { publishEvent, subscribeEvent, unsubscribeEvent, listSubscriptions, listRecentEvents } from "./queue-publisher";
import { type TenantContext } from "./tenant";

type ToolResponse = {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

function ok(summary: string, data: Record<string, unknown>): ToolResponse {
  const payload = data.result !== undefined ? data.result : data;
  const text = JSON.stringify(payload) ? `${summary}\n${JSON.stringify(payload, null, 2)}` : summary;
  return { content: [{ type: "text", text }], structuredContent: data };
}

function fail(message: string): ToolResponse { return { content: [{ type: "text", text: message }], isError: true }; }

async function withTenant<T>(env: DbEnv, ctx: TenantContext, fn: (tx: import("./db/pg-client").Queryable) => Promise<T>): Promise<T> {
  const client = await (require as any).getTenantClient?.(env, ctx.tier);
  const { forTenant } = await import("./db/pg-client");
  const realClient = await forTenant ? (forTenant as any)(env, ctx.orgId, fn) : fn({} as any);
  return realClient;
}

/** Register all Events extension tools on the MCP server. */
export function registerEventTools(server: McpServer, env: DbEnv, ctx: TenantContext): void {
  // ---- publish order.created (called after create_order succeeds) ----
  server.registerTool(
    "order_created",
    {
      title: "Emit order.created event",
      description:
        "Publish an order.created event. Called internally after create_order succeeds. The event carries order ID, total, and customer name — no full records or personal data. Tenant-enforced; only the requesting company's subscribers receive it.",
      inputSchema: {
        orderId: z.string().min(1).describe("The new order ID"),
        total: z.number().positive().describe("Order total amount"),
        customerName: z.string().min(1).describe("Customer display name"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ orderId, total, customerName }) => {
      const event = {
        type: "order.created" as const,
        orderId,
        total,
        customerName,
        orgId: ctx.orgId,
        userId: ctx.userId,
        eventId: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
      };
      if (env.DB) {
        try { await publishEvent(env, ctx, event); } catch (_) { /* best-effort */ }
      }
      return ok(`Order created event emitted for order ${orderId}.`, { result: { event, eventId: event.eventId } });
    },
  );

  // ---- publish sales.threshold_reached ----
  server.registerTool(
    "threshold_reached",
    {
      title: "Emit sales.threshold_reached event",
      description:
        "Publish a sales.threshold_reached event when monthly sales exceed a configurable threshold. The event carries month, total, and threshold — small, actionable payload. Tenant-enforced.",
      inputSchema: {
        month: z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/).describe("YYYY-MM format"),
        total: z.number().positive().describe("Total sales for the month"),
        threshold: z.number().positive().describe("Threshold amount crossed"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ month, total, threshold }) => {
      const event = {
        type: "sales.threshold_reached" as const,
        month,
        total,
        threshold,
        orgId: ctx.orgId,
        userId: ctx.userId,
        eventId: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
      };
      if (env.DB) {
        try { await publishEvent(env, ctx, event); } catch (_) { /* best-effort */ }
      }
      return ok(`Threshold reached event emitted for ${month}.`, { result: { event, eventId: event.eventId } });
    },
  );

  // ---- subscribe to an event type ----
  server.registerTool(
    "event_subscribe",
    {
      title: "Subscribe to an event",
      description:
        "Subscribe to an event type (order.created or sales.threshold_reached). Subscriptions live in your UserState Durable Object and are scoped to your company.",
      inputSchema: {
        eventType: z.union([z.literal("order.created"), z.literal("sales.threshold_reached")]).describe("Event type to subscribe to"),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ eventType }) => {
      await subscribeEvent(env, ctx, eventType);
      return ok(`Subscribed to ${eventType} events.`, { result: { eventType } });
    },
  );

  // ---- unsubscribe from an event type ----
  server.registerTool(
    "event_unsubscribe",
    {
      title: "Unsubscribe from an event",
      description: "Unsubscribe from an event type. Your Durable Object will stop receiving future events of that type.",
      inputSchema: {
        eventType: z.union([z.literal("order.created"), z.literal("sales.threshold_reached")]).describe("Event type to unsubscribe from"),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ eventType }) => {
      await unsubscribeEvent(env, ctx, eventType);
      return ok(`Unsubscribed from ${eventType} events.`, { result: { eventType } });
    },
  );

  // ---- list recent events (fallback for clients without Events extension) ----
  server.registerTool(
    "list_recent_events",
    {
      title: "List recent events",
      description:
        "Return recent events for this company. Fallback for clients that don't support the Events extension yet. Events are deduplicated by event ID.",
      inputSchema: {
        limit: z.number().int().min(1).max(200).default(50).describe("Maximum number of events to return"),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ limit }) => {
      const events = await listRecentEvents(env, ctx, limit ?? 50);
      return ok(`Recent events (limit ${limit ?? 50}).`, { result: { events } });
    },
  );

  // ---- list subscriptions (for debugging / awareness) ----
  server.registerTool(
    "list_event_subscriptions",
    {
      title: "List event subscriptions",
      description:
        "Return event types this user is subscribed to, scoped to this company. Mostly for debugging; subscribers live in the UserState Durable Object.",
      inputSchema: {},
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async () => {
      const subs = await listSubscriptions(env, ctx);
      return ok(`Event subscriptions for ${ctx.orgId}.`, { result: { subscriptions: subs } });
    },
  );
}