import { getTenantClient, forTenant, type DbEnv, type Queryable } from "./db/pg-client";
import { EVENT_ORDER_CREATED, EVENT_THRESHOLD_REACHED, type OrderCreatedEvent, type ThresholdReachedEvent, type EventRecord } from "./events";
import { tenantEnvelope, type TenantContext } from "./tenant";

const QUEUE_NAME = "step19-order-events";

type TaskEnv = DbEnv & { ORDER_EVENTS?: any; USER_STATE?: any };

async function withTenant<T>(env: DbEnv, ctx: TenantContext, fn: (tx: Queryable) => Promise<T>): Promise<T> {
  const client = await getTenantClient(env, ctx.tier);
  return forTenant(client, ctx.orgId, fn);
}

// Persist an event record in Postgres (for list_recent_events fallback and audit)
async function persistEventRecord(env: DbEnv, ctx: TenantContext, event: EventRecord): Promise<void> {
  await withTenant(env, ctx, async (tx) => {
    await tx.query(
      `INSERT INTO events (org_id, event_type, event_id, payload, created_at, user_id)
       VALUES ($1, $2, $3, $4::jsonb, now(), $5)`,
      [ctx.orgId, event.type, event.eventId, JSON.stringify(event), event.userId],
    );
  });
}

// Publish event through Queue (step 12 pattern)
export async function publishEvent(env: TaskEnv, ctx: TenantContext, event: EventRecord): Promise<void> {
  // 1. Persist for list_recent_events fallback
  if ((env as any).HYPERDRIVE || (env as any).DEV_NEON_URL) {
    try { await persistEventRecord(env as DbEnv, ctx, event); } catch (_) { /* best-effort */ }
  }
  // 2. Publish through Queue so slow clients don't block
  if (env.ORDER_EVENTS) {
    try {
      const message = JSON.stringify({
        eventId: event.eventId,
        eventType: event.type,
        orgId: event.orgId,
        userId: event.userId,
        payload: event,
      });
      // Workers Queue send - using the Queue binding
      // The actual binding is env.ORDER_EVENTS (Queue namespace)
      await env.ORDER_EVENTS.send(message);
    } catch (_) { /* best-effort; Queue full does not block the tool call */ }
  }
  // 3. Also persist subscription state in UserState DO will deliver later
  // The DO delivery happens when the model makes its next request;
  // the queue just holds the event until the client polls or the
  // server pushes via webhook.
}

// Subscription management in Postgres (fallback; live subscriptions in UserState DO)
export async function subscribeEvent(env: DbEnv, ctx: TenantContext, eventType: string): Promise<void> {
  await withTenant(env, ctx, async (tx) => {
    await tx.query(
      `INSERT INTO event_subscriptions (org_id, event_type, subscriber_user_id, subscribed_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (org_id, event_type, subscriber_user_id) DO NOTHING`,
      [ctx.orgId, eventType, ctx.userId],
    );
  });
}

export async function unsubscribeEvent(env: DbEnv, ctx: TenantContext, eventType: string): Promise<void> {
  await withTenant(env, ctx, async (tx) => {
    await tx.query(
      `DELETE FROM event_subscriptions WHERE org_id = $1 AND event_type = $2 AND subscriber_user_id = $3`,
      [ctx.orgId, eventType, ctx.userId],
    );
  });
}

export async function listSubscriptions(env: DbEnv, ctx: TenantContext): Promise<Array<{ eventType: string }>> {
  const r = await withTenant(env, ctx, async (tx) => {
    const res = await tx.query(
      `SELECT DISTINCT event_type FROM event_subscriptions WHERE org_id = $1`,
      [ctx.orgId],
    );
    return res.rows.map((row: any) => ({ eventType: row.event_type }));
  });
  return r;
}

export async function listRecentEvents(env: DbEnv, ctx: TenantContext, limit = 50): Promise<EventRecord[]> {
  const r = await withTenant(env, ctx, async (tx) => {
    const res = await tx.query(
      `SELECT event_type, event_id, payload, created_at, user_id FROM events WHERE org_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [ctx.orgId, limit],
    );
    const events: EventRecord[] = [];
    for (const row of res.rows) {
      const parsed = JSON.parse((row.payload as string) || "{}") as unknown as EventRecord;
      parsed.orgId = ctx.orgId;
      parsed.userId = (row.user_id as string) ?? ctx.userId;
      parsed.createdAt = (row.created_at as string) ?? new Date().toISOString();
      events.push(parsed);
    }
    return events;
  });
  return r;
}

// Tenant isolation check: only return events/subscriptions for the authenticated org
export function assertTenant(orgId: string, ctx: TenantContext): void {
  if (ctx.orgId !== orgId) {
    throw new Error("Cross-tenant access denied");
  }
}