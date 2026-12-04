import { z } from "zod";

export const EVENT_ORDER_CREATED = "order.created";
export const EVENT_THRESHOLD_REACHED = "sales.threshold_reached";

export const eventSchema = z.union([
  z.object({
    type: z.literal(EVENT_ORDER_CREATED),
    orderId: z.string().min(1),
    total: z.number().positive(),
    customerName: z.string().min(1),
    orgId: z.string().min(1),
    userId: z.string().min(1),
    eventId: z.string().min(1),
    createdAt: z.string().datetime(),
  }),
  z.object({
    type: z.literal(EVENT_THRESHOLD_REACHED),
    month: z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/),
    total: z.number().positive(),
    threshold: z.number().positive(),
    orgId: z.string().min(1),
    userId: z.string().min(1),
    eventId: z.string().min(1),
    createdAt: z.string().datetime(),
  }),
]);

export type OrderCreatedEvent = z.infer<typeof eventSchema> & { type: typeof EVENT_ORDER_CREATED };
export type ThresholdReachedEvent = z.infer<typeof eventSchema> & { type: typeof EVENT_THRESHOLD_REACHED };
export type EventRecord = OrderCreatedEvent | ThresholdReachedEvent;

export const eventId = (): string => crypto.randomUUID();

export function makeOrderCreatedEvent({
  orderId,
  total,
  customerName,
  orgId,
  userId,
}: {
  orderId: string;
  total: number;
  customerName: string;
  orgId: string;
  userId: string;
}): OrderCreatedEvent {
  const id = eventId();
  return {
    type: EVENT_ORDER_CREATED,
    orderId,
    total,
    customerName,
    orgId,
    userId,
    eventId: id,
    createdAt: new Date().toISOString(),
  };
}

export function makeThresholdReachedEvent({
  month,
  total,
  threshold,
  orgId,
  userId,
}: {
  month: string;
  total: number;
  threshold: number;
  orgId: string;
  userId: string;
}): ThresholdReachedEvent {
  const id = eventId();
  return {
    type: EVENT_THRESHOLD_REACHED,
    month,
    total,
    threshold,
    orgId,
    userId,
    eventId: id,
    createdAt: new Date().toISOString(),
  };
}

// Subscription record type
export type SubscriptionRecord = {
  orgId: string;
  eventType: string;
  subscriberUserId: string;
  subscribedAt: string;
};

// In-memory subscription store (replaced by Durable Object in production)
// This is kept for unit-test compatibility; real subscriptions live in UserState DO.
export const Subscription = z.object({
  orgId: z.string().min(1),
  eventType: z.string().min(1),
  subscriberUserId: z.string().min(1),
  subscribedAt: z.string().datetime(),
});