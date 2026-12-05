import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { untrustedDataBlock } from "./security";
import { getTenantClient, forTenant, type DbEnv, type Queryable } from "./db/pg-client";
import { insertOrder } from "./db/queries";
import type { TenantContext } from "./tenant";
import { tenantObjectName } from "./tenant";
import type { Owner, DraftOrder, RateLimitResult } from "./durable-objects";
import { WIDGET_URIS } from "./widgets";

type ToolResponse = {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

function ok(summary: string, data: Record<string, unknown>, meta?: Record<string, unknown>): ToolResponse {
  const payload = data.result !== undefined ? data.result : data;
  const text = `${summary}\n${untrustedDataBlock("result", payload)}`;
  return { content: [{ type: "text", text }], structuredContent: data, ...(meta ? { _meta: meta } : {}) };
}

function fail(message: string): ToolResponse {
  return { content: [{ type: "text", text: message }], isError: true };
}

const owner = (ctx: TenantContext): Owner => ({ orgId: ctx.orgId, userId: ctx.userId });

/** Object name always comes from the verified tenant, never from tool input. */
export function userStateStub(env: DbEnv, ctx: TenantContext) {
  if (env.USER_STATE === undefined) return null;
  const id = env.USER_STATE.idFromName(tenantObjectName(ctx));
  return env.USER_STATE.get(id);
}

/**
 * Write tools call this first. With no binding (unit tests) it is a no-op;
 * in production the Durable Object enforces 20 writes/user/minute exactly.
 */
export async function checkWriteLimit(env: DbEnv, ctx: TenantContext): Promise<RateLimitResult> {
  const stub = userStateStub(env, ctx);
  if (stub === null) return { allowed: true, retryAfterMs: 0, count: 0 };
  return stub.checkWrite(owner(ctx));
}

export function rateLimitError(result: RateLimitResult): ToolResponse {
  const seconds = Math.ceil(result.retryAfterMs / 1000);
  return fail(
    `Rate limit reached: at most 20 write calls per minute for this user. Try again in ${seconds} second(s).`,
  );
}

function withTenant(env: DbEnv, ctx: TenantContext) {
  return async <T>(fn: (tx: Queryable) => Promise<T>): Promise<T> => {
    const client = await getTenantClient(env, ctx.tier);
    return forTenant(client, ctx.orgId, fn);
  };
}

function errorText(error: unknown): ToolResponse {
  const code = error instanceof Error ? error.message : String(error);
  if (code === "PRODUCT_NOT_FOUND" || code === "CUSTOMER_NOT_FOUND") return fail("Not found.");
  if (code === "DRAFT_INCOMPLETE") return fail("The draft is not complete: set a customer and at least one item before submitting.");
  return fail("The request could not be completed. Check the tool arguments and try again.");
}

export function registerDraftTools(
  server: McpServer,
  ctx: TenantContext,
  env: DbEnv,
  opts: { submit?: boolean } = {},
): void {
  const run = withTenant(env, ctx);

  server.registerTool(
    "add_to_draft",
    {
      title: "Add to draft order",
      description:
        "Build an order over several messages. Set the customer and/or add a product line to your own private draft. The draft persists in your user's Durable Object until you submit or clear it. This is a write call and counts against the per-user rate limit.",
      inputSchema: {
        customerId: z.string().min(1).max(100).optional().describe("Id of an existing customer in your company."),
        productId: z.string().min(1).max(100).optional().describe("Id of an existing product in your company."),
        quantity: z.number().int().min(1).max(10000).default(1).optional().describe("Quantity for this product line."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      outputSchema: { result: z.record(z.string(), z.unknown()) },
    },
    async ({ customerId, productId, quantity }) => {
      if (!customerId && !productId) return fail("Provide customerId and/or productId.");
      const limit = await checkWriteLimit(env, ctx);
      if (!limit.allowed) return rateLimitError(limit);
      const stub = userStateStub(env, ctx);
      if (stub === null) return fail("User state is not configured.");
      try {
        let draft: DraftOrder | null;
        if (customerId) draft = await stub.setCustomer(owner(ctx), customerId);
        else draft = await stub.getDraft(owner(ctx));
        if (productId) {
          draft = await stub.addItem(owner(ctx), { productId, quantity: quantity ?? 1 });
        }
        return ok("Draft updated.", { result: draft ?? { customerId: null, items: [] } });
      } catch (error) {
        return errorText(error);
      }
    },
  );

  server.registerTool(
    "view_draft",
    {
      title: "View draft order",
      description:
        "Read the current draft order from your own private Durable Object. Does not change state and does not count against the write rate limit.",
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      outputSchema: { result: z.record(z.string(), z.unknown()) },
    },
    async () => {
      const stub = userStateStub(env, ctx);
      if (stub === null) return fail("User state is not configured.");
      try {
        const draft = await stub.getDraft(owner(ctx));
        const d = draft ?? { customerId: null, items: [] as any[] };
        const items = Array.isArray((d as any).items) ? (d as any).items : [];
        return ok(draft === null ? "No draft." : "Draft loaded.", { result: d, title: "Draft order", subtitle: draft ? "Current draft" : "No draft", sections: [{ heading: "Draft", items: [`Customer: ${(d as any).customerId ?? "not set"}`, `Items: ${items.length}`] }] }, { ui: { resourceUri: WIDGET_URIS.report } });
      } catch (error) {
        return errorText(error);
      }
    },
  );

  server.registerTool(
    "clear_draft",
    {
      title: "Clear draft order",
      description:
        "Discard your current draft order from your Durable Object. This is a write call and counts against the per-user rate limit. Destructive to the draft; call only when the user clearly intends to discard it.",
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
      outputSchema: { result: z.object({ cleared: z.boolean() }) },
    },
    async () => {
      const limit = await checkWriteLimit(env, ctx);
      if (!limit.allowed) return rateLimitError(limit);
      const stub = userStateStub(env, ctx);
      if (stub === null) return fail("User state is not configured.");
      try {
        await stub.clearDraft(owner(ctx));
        return ok("Draft cleared.", { result: { cleared: true } });
      } catch (error) {
        return errorText(error);
      }
    },
  );

  // The legacy submit creates a sales-era order table row; this product has no
  // such table, so the capstone server registers the draft tools without it.
  if (opts.submit === false) return;

  server.registerTool(
    "submit_draft",
    {
      title: "Submit draft order",
      description:
        "Validate your draft and create the order in Neon using the company-scoped create_order logic. The draft is cleared only after the order is saved. This is a write call and counts against the per-user rate limit.",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      outputSchema: { result: z.record(z.string(), z.unknown()) },
    },
    async () => {
      const limit = await checkWriteLimit(env, ctx);
      if (!limit.allowed) return rateLimitError(limit);
      const stub = userStateStub(env, ctx);
      if (stub === null) return fail("User state is not configured.");
      try {
        const draft = await stub.getDraft(owner(ctx));
        if (!draft || !draft.customerId || draft.items.length === 0) {
          return fail("DRAFT_INCOMPLETE");
        }
        const orderId = await run((tx) =>
          insertOrder(tx, ctx.orgId, {
            customerId: draft.customerId as string,
            items: draft.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
          }),
        );
        await stub.clearDraft(owner(ctx));
        return ok(`Created order ${orderId} from draft.`, { result: { orderId } });
      } catch (error) {
        return errorText(error);
      }
    },
  );
}
