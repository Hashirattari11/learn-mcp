import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { untrustedDataBlock } from "./security";
import type { DbEnv } from "./db/pg-client";
import type { TenantContext } from "./tenant";
import { InventoryError, safeError } from "./inventory-service";
import { createSalesOrder, getSalesOrder, listSalesOrders, updateSalesOrder, updateSalesOrderStatus } from "./sales-service";

type ToolResponse = { content: Array<{ type: "text"; text: string }>; structuredContent?: Record<string, unknown>; isError?: boolean };

function ok(summary: string, result: unknown): ToolResponse {
  return {
    content: [{ type: "text", text: `${summary}\n${untrustedDataBlock("result", result)}` }],
    structuredContent: { result },
  };
}
function fail(error: unknown): ToolResponse {
  const e = safeError(error);
  const message = e instanceof InventoryError ? e.message : "The operation could not be completed. Please try again.";
  const code = e instanceof InventoryError ? e.code : "INTERNAL";
  return { content: [{ type: "text", text: message }], structuredContent: { result: { status: "error", code, recoverable: e.recoverable } }, isError: true };
}

const id = z.string().uuid();
const orderItem = z.object({
  productId: z.string().uuid().optional().describe("Existing catalog product. Omit for a manual non-inventory item."),
  name: z.string().max(200).optional().describe("Manual item name (required when productId is omitted)."),
  sku: z.string().max(80).optional(),
  quantity: z.number().int().positive().max(100_000),
  unitPriceCents: z.number().int().min(0).max(100_000_000),
});

export function registerSalesTools(server: McpServer, ctx: TenantContext, env: DbEnv): void {
  server.registerTool("list_customer_orders", {
    title: "List customer orders",
    description: "List customer sales orders for the signed-in company with optional status filter and search. Customer orders are separate from supplier purchase orders.",
    inputSchema: {
      status: z.enum(["draft", "confirmed", "processing", "ready_to_ship", "shipped", "delivered", "cancelled", "fulfilled"]).optional(),
      search: z.string().max(120).optional(),
      limit: z.number().int().min(1).max(200).optional(),
    },
    outputSchema: { result: z.array(z.record(z.string(), z.unknown())) },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (args) => { try { return ok("Customer orders.", await listSalesOrders(env, ctx, args)); } catch (e) { return fail(e); } });

  server.registerTool("get_customer_order", {
    title: "Get customer order",
    description: "Get one customer order with items, status history and related stock movements. Only orders of the signed-in company are visible.",
    inputSchema: { soId: id },
    outputSchema: { result: z.record(z.string(), z.unknown()) },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ soId }) => { try { return ok("Customer order details.", await getSalesOrder(env, ctx, soId)); } catch (e) { return fail(e); } });

  server.registerTool("create_customer_order", {
    title: "Create customer order",
    description: "Create a draft customer order. Items may reference an existing product OR be manual non-inventory items (name + price). Manual items never affect stock. Stock is reserved only when the order is confirmed.",
    inputSchema: {
      soNumber: z.string().max(80).optional(),
      customerId: z.string().uuid().optional(),
      customerName: z.string().max(200).optional(),
      customerEmail: z.string().email().max(200).optional(),
      customerPhone: z.string().max(60).optional(),
      shipTo: z.string().max(500).optional(),
      notes: z.string().max(2000).optional(),
      discountCents: z.number().int().min(0).optional(),
      taxCents: z.number().int().min(0).optional(),
      items: z.array(orderItem).min(1).max(100),
    },
    outputSchema: { result: z.record(z.string(), z.unknown()) },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (args) => { try { return ok("Customer order created.", await createSalesOrder(env, ctx, args)); } catch (e) { return fail(e); } });

  server.registerTool("update_customer_order", {
    title: "Update customer order",
    description: "Edit a DRAFT customer order (customer/contact/shipping fields, notes, discount, tax and optionally replace all items). Stock is untouched. Confirmed orders must be changed through status transitions instead.",
    inputSchema: {
      soId: id,
      customerId: z.string().uuid().optional(),
      customerEmail: z.string().email().max(200).optional(),
      customerPhone: z.string().max(60).optional(),
      shipTo: z.string().max(500).optional(),
      notes: z.string().max(2000).optional(),
      discountCents: z.number().int().min(0).optional(),
      taxCents: z.number().int().min(0).optional(),
      items: z.array(orderItem).min(1).max(100).optional(),
    },
    outputSchema: { result: z.record(z.string(), z.unknown()) },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ soId, ...rest }) => { try { return ok("Customer order updated.", await updateSalesOrder(env, ctx, soId, rest)); } catch (e) { return fail(e); } });

  server.registerTool("update_customer_order_status", {
    title: "Update customer order status",
    description: "Move a customer order through the documented state machine (draft, confirmed, processing, ready_to_ship, shipped, delivered, cancelled). Confirming reserves stock; shipping deducts stock and records movements; cancelling releases reservations. Invalid transitions are refused.",
    inputSchema: {
      soId: id,
      status: z.enum(["confirmed", "processing", "ready_to_ship", "shipped", "delivered", "cancelled", "fulfilled"]),
      note: z.string().max(1000).optional(),
    },
    outputSchema: { result: z.record(z.string(), z.unknown()) },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, async ({ soId, status, note }) => { try { return ok("Customer order updated.", await updateSalesOrderStatus(env, ctx, soId, { status, note })); } catch (e) { return fail(e); } });
}
