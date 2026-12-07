import type { McpServer } from "@modelcontextprotocol/server";
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import { untrustedDataBlock, sealRequestState, verifyRequestState } from "./security";
import type { DbEnv } from "./db/pg-client";
import type { TenantContext } from "./tenant";
import { WIDGET_URIS } from "./widgets";
import {
  InventoryError, safeError,
  productCreateSchema, productUpdateSchema, supplierCreateSchema, supplierUpdateSchema,
  movementSchema, purchaseOrderCreateSchema, purchaseOrderUpdateSchema,
  listProducts, getProduct, createProduct, updateProduct, deactivateProduct,
  listSuppliers, getSupplier, createSupplier, updateSupplier,
  listStockLevels, getLowStockProducts, recordStockMovement, listStockMovements,
  listPurchaseOrders, getPurchaseOrder, createPurchaseOrder, updatePurchaseOrder, receivePurchaseOrder,
  getInventoryDashboardSummary,
} from "./inventory-service";

type ToolResponse = { content: Array<{ type: "text"; text: string }>; structuredContent?: Record<string, unknown>; isError?: boolean; _meta?: Record<string, unknown> };

function ok(summary: string, result: unknown, meta?: Record<string, unknown>): ToolResponse {
  return {
    content: [{ type: "text", text: `${summary}\n${untrustedDataBlock("result", result)}` }],
    structuredContent: { result },
    ...(meta ? { _meta: meta } : {}),
  };
}
function fail(error: unknown): ToolResponse {
  const e = safeError(error);
  const message = e instanceof InventoryError ? e.message : "The operation could not be completed. Please try again.";
  const code = e instanceof InventoryError ? e.code : "INTERNAL";
  return { content: [{ type: "text", text: message }], structuredContent: { result: { status: "error", code, recoverable: e.recoverable } }, isError: true };
}

const id = z.string().uuid();
const limit = z.number().int().min(1).max(200).optional();

export function registerInventoryTools(server: McpServer, ctx: TenantContext, env: DbEnv): void {
  // Products
  server.registerTool("list_products", {
    title: "List products",
    description: "List active products for the signed-in company with optional search, category filter and pagination.",
    inputSchema: { search: z.string().max(120).optional(), category: z.string().max(80).optional(), limit, offset: z.number().int().min(0).optional() },
    outputSchema: { result: z.array(z.record(z.string(), z.unknown())) },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (args) => { try { return ok("Products for your company.", await listProducts(env, ctx, args)); } catch (e) { return fail(e); } });

  server.registerTool("get_product", {
    title: "Get product",
    description: "Get product details by ID. Only products owned by the signed-in company are visible.",
    inputSchema: { productId: id },
    outputSchema: { result: z.record(z.string(), z.unknown()) },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ productId }) => { try { return ok("Product details.", await getProduct(env, ctx, productId)); } catch (e) { return fail(e); } });

  server.registerTool("create_product", {
    title: "Create product",
    description: "Create a product for the signed-in company. Requires manager or owner role. Organization ownership is server-derived.",
    inputSchema: productCreateSchema.shape,
    outputSchema: { result: z.record(z.string(), z.unknown()) },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (args) => { try { return ok("Product created.", await createProduct(env, ctx, args as any)); } catch (e) { return fail(e); } });

  server.registerTool("update_product", {
    title: "Update product",
    description: "Update permitted product fields. Requires manager or owner role. Use active=false to archive a product.",
    inputSchema: { productId: id, ...productUpdateSchema.shape },
    outputSchema: { result: z.record(z.string(), z.unknown()) },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ productId, ...rest }) => { try { return ok("Product updated.", await updateProduct(env, ctx, productId, rest as any)); } catch (e) { return fail(e); } });

  // Suppliers
  server.registerTool("list_suppliers", {
    title: "List suppliers",
    description: "List active suppliers for the signed-in company with optional search and pagination.",
    inputSchema: { search: z.string().max(120).optional(), limit, offset: z.number().int().min(0).optional() },
    outputSchema: { result: z.array(z.record(z.string(), z.unknown())) },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (args) => { try { return ok("Suppliers for your company.", await listSuppliers(env, ctx, args)); } catch (e) { return fail(e); } });

  server.registerTool("get_supplier", {
    title: "Get supplier",
    description: "Get supplier details by ID. Only suppliers owned by the signed-in company are visible.",
    inputSchema: { supplierId: id },
    outputSchema: { result: z.record(z.string(), z.unknown()) },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ supplierId }) => { try { return ok("Supplier details.", await getSupplier(env, ctx, supplierId)); } catch (e) { return fail(e); } });

  server.registerTool("create_supplier", {
    title: "Create supplier",
    description: "Create a supplier for the signed-in company. Requires manager or owner role.",
    inputSchema: supplierCreateSchema.shape,
    outputSchema: { result: z.record(z.string(), z.unknown()) },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (args) => { try { return ok("Supplier created.", await createSupplier(env, ctx, args as any)); } catch (e) { return fail(e); } });

  server.registerTool("update_supplier", {
    title: "Update supplier",
    description: "Update supplier contact, terms and lead time. Requires manager or owner role.",
    inputSchema: { supplierId: id, ...supplierUpdateSchema.shape },
    outputSchema: { result: z.record(z.string(), z.unknown()) },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ supplierId, ...rest }) => { try { return ok("Supplier updated.", await updateSupplier(env, ctx, supplierId, rest as any)); } catch (e) { return fail(e); } });

  // Stock
  server.registerTool("list_stock_levels", {
    title: "List stock levels",
    description: "List current on-hand and reserved stock by product/location for the signed-in company.",
    inputSchema: { productId: id.optional(), limit },
    outputSchema: { result: z.array(z.record(z.string(), z.unknown())) },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (args) => { try { return ok("Stock levels.", await listStockLevels(env, ctx, args)); } catch (e) { return fail(e); } });

  server.registerTool("get_low_stock_products", {
    title: "Find low-stock products",
    description: "List products at or below their reorder point with suggested reorder quantities, based on real stock records.",
    inputSchema: { limit },
    outputSchema: { result: z.array(z.record(z.string(), z.unknown())) },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (args) => { try { return ok("Low-stock products.", await getLowStockProducts(env, ctx, args)); } catch (e) { return fail(e); } });

  server.registerTool("record_stock_movement", {
    title: "Record stock movement",
    description: "Record stock-in (received), stock-out (sold), or a signed adjustment. Updates stock and writes a movement record in one transaction; negative on-hand is refused.",
    inputSchema: movementSchema.shape,
    outputSchema: { result: z.record(z.string(), z.unknown()) },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (args) => { try { return ok("Stock movement recorded.", await recordStockMovement(env, ctx, args as any)); } catch (e) { return fail(e); } });

  server.registerTool("list_stock_movements", {
    title: "List stock movements",
    description: "List traceable stock movement history, optionally filtered by product or movement type.",
    inputSchema: { productId: id.optional(), movementType: z.enum(["received", "sold", "adjustment"]).optional(), limit },
    outputSchema: { result: z.array(z.record(z.string(), z.unknown())) },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (args) => { try { return ok("Stock movement history.", await listStockMovements(env, ctx, args)); } catch (e) { return fail(e); } });

  // Purchase orders
  server.registerTool("list_purchase_orders", {
    title: "List purchase orders",
    description: "List purchase orders for the signed-in company, optionally filtered by status.",
    inputSchema: { status: z.enum(["draft", "submitted", "approved", "ordered", "received", "cancelled"]).optional(), limit },
    outputSchema: { result: z.array(z.record(z.string(), z.unknown())) },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (args) => { try { return ok("Purchase orders.", await listPurchaseOrders(env, ctx, args)); } catch (e) { return fail(e); } });

  server.registerTool("get_purchase_order", {
    title: "Get purchase order",
    description: "Get purchase order header, items and server-computed total for the signed-in company.",
    inputSchema: { poId: id },
    outputSchema: { result: z.record(z.string(), z.unknown()) },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ poId }) => { try { return ok("Purchase order details.", await getPurchaseOrder(env, ctx, poId)); } catch (e) { return fail(e); } });

  server.registerTool("create_purchase_order", {
    title: "Create purchase order",
    description: "Create a draft purchase order with items. Requires manager or owner role. Totals are computed server-side from validated products and quantities.",
    inputSchema: purchaseOrderCreateSchema.shape,
    outputSchema: { result: z.record(z.string(), z.unknown()) },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (args) => { try { return ok("Purchase order created.", await createPurchaseOrder(env, ctx, args as any)); } catch (e) { return fail(e); } });

  server.registerTool("update_purchase_order", {
    title: "Update purchase order",
    description: "Update an order's permitted fields, add draft items, or advance its status through valid transitions. Cancelling an order requires a server-verified confirmation token.",
    inputSchema: {
      ...purchaseOrderUpdateSchema.shape,
      confirmationToken: z.string().max(4000).optional().describe("Token returned by a prior input_required response when cancelling an order."),
    },
    outputSchema: { result: z.record(z.string(), z.unknown()) },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ confirmationToken, ...rest }) => {
    try {
      if (rest.status === "cancelled") {
        const secret = (env as any).BILLING_REQUEST_STATE_SECRET || (env as any).BETTER_AUTH_SECRET;
        const args = { poId: rest.poId, status: "cancelled" };
        if (!confirmationToken) {
          if (!secret) return { content: [{ type: "text", text: "Cancellation confirmation is not configured." }], structuredContent: { result: { status: "error", code: "CONFIRMATION_UNAVAILABLE", recoverable: true } }, isError: true };
          const token = await sealRequestState(secret, { orgId: ctx.orgId, userId: ctx.userId, tool: "update_purchase_order", action: "cancel_purchase_order", args, ttlMs: 10 * 60 * 1000 });
          return ok("Cancellation requires confirmation.", { kind: "input_required", status: "input_required", message: "Cancelling this purchase order is destructive. Confirm to proceed.", confirmationToken: token, estimatedUsageCost: 1 });
        }
        if (!secret) return fail(new InventoryError("CONFIRMATION_UNAVAILABLE", "Cancellation confirmation is not configured."));
        const verified = await verifyRequestState(secret, confirmationToken, { orgId: ctx.orgId, userId: ctx.userId, tool: "update_purchase_order", action: "cancel_purchase_order", args });
        if (!verified.ok) return fail(new InventoryError("CONFIRMATION_INVALID", `Confirmation invalid or expired (${verified.reason}). Retry to get a new token.`));
      }
      return ok("Purchase order updated.", await updatePurchaseOrder(env, ctx, rest as any));
    } catch (e) { return fail(e); }
  });

  server.registerTool("receive_purchase_order", {
    title: "Receive purchase order",
    description: "Record received quantities for purchase-order items (partial receiving supported). Increases stock exactly once per received unit, writes stock-in movements and updates the purchase-order status to partially received or received. Requires manager or owner role.",
    inputSchema: {
      poId: id,
      items: z.array(z.object({ poItemId: z.string().uuid(), quantity: z.number().int().positive().max(1_000_000) })).min(1).max(200),
    },
    outputSchema: { result: z.record(z.string(), z.unknown()) },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async ({ poId, items }) => { try { return ok("Purchase order received.", await receivePurchaseOrder(env, ctx, poId, { items })); } catch (e) { return fail(e); } });

  // Phase 6: widget-backed tools for MCP Apps intent selection.
  registerAppTool(server, "show_products", {
    title: "Show products",
    description: "Show the product catalog for the signed-in company in an interactive table. Use for product lookup, browsing products, or finding a product/SKU. Read-only.",
    inputSchema: { search: z.string().max(120).optional(), category: z.string().max(80).optional(), limit },
    outputSchema: { result: z.array(z.record(z.string(), z.unknown())) },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: { ui: { resourceUri: WIDGET_URIS.productsTable } },
  }, async (args) => { try { return ok("Products for your company.", await listProducts(env, ctx, args as any)); } catch (e) { return fail(e); } });

  registerAppTool(server, "show_stock_levels", {
    title: "Show stock levels",
    description: "Show current inventory stock levels in an interactive view. Use when the user asks to check inventory, stock levels, on-hand quantities, or which products need restocking. Read-only.",
    inputSchema: { productId: id.optional(), lowStockOnly: z.boolean().optional(), limit },
    outputSchema: { result: z.array(z.record(z.string(), z.unknown())) },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: { ui: { resourceUri: WIDGET_URIS.stockLevels } },
  }, async (args) => { try {
    const rows = args.lowStockOnly ? await getLowStockProducts(env, ctx, { limit: args.limit }) : await listStockLevels(env, ctx, { productId: args.productId, limit: args.limit } as any);
    return ok(args.lowStockOnly ? "Low-stock products." : "Stock levels.", rows);
  } catch (e) { return fail(e); } });

  registerAppTool(server, "show_reorder_form", {
    title: "Show reorder form",
    description: "Show a reorder form with low-stock products and supplier selection. Use when the user asks to reorder, restock, or create a purchase order from low-stock items. The form requires explicit user submission before creating a draft purchase order.",
    inputSchema: { limit },
    outputSchema: { result: z.array(z.record(z.string(), z.unknown())) },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: { ui: { resourceUri: WIDGET_URIS.reorderForm } },
  }, async (args) => { try { return ok("Low-stock products for reorder.", await getLowStockProducts(env, ctx, { limit: args.limit })); } catch (e) { return fail(e); } });

  registerAppTool(server, "show_purchase_order", {
    title: "Show purchase order",
    description: "Show purchase order details in an interactive card. Use when the user asks to view a purchase order, PO details, or update purchase order status. Status changes require explicit confirmation.",
    inputSchema: { poId: id },
    outputSchema: { result: z.record(z.string(), z.unknown()) },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: { ui: { resourceUri: WIDGET_URIS.purchaseOrderCard } },
  }, async ({ poId }) => { try { return ok("Purchase order details.", await getPurchaseOrder(env, ctx, poId)); } catch (e) { return fail(e); } });

  registerAppTool(server, "inventory_dashboard", {
    title: "Inventory dashboard",
    description: "Show an inventory KPI dashboard with real authorized counts: active products, low-stock items, suppliers, open purchase orders, and recent movements. Use for inventory overview/summary requests. Read-only; no fabricated metrics.",
    inputSchema: { limit: z.number().int().min(1).max(20).optional() },
    outputSchema: { result: z.record(z.string(), z.unknown()) },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: { ui: { resourceUri: WIDGET_URIS.kpiDashboard } },
  }, async (args) => {
    try {
      const lim = args.limit ?? 5;
      const summary = await getInventoryDashboardSummary(env, ctx, { movementLimit: lim });
      const result = {
        title: "Inventory overview",
        kpis: [
          { label: "Active products", value: summary.productsCount, note: "Active catalog records", tone: "neutral" },
          { label: "Low stock items", value: summary.lowStockCount, note: "At or below reorder point", tone: summary.lowStockCount > 0 ? "warn" : "ok" },
          { label: "Suppliers", value: summary.suppliersCount, note: "Active suppliers", tone: "neutral" },
          { label: "Open purchase orders", value: summary.openPurchaseOrdersCount, note: "Draft/submitted/approved/ordered", tone: summary.openPurchaseOrdersCount > 0 ? "neutral" : "ok" },
        ],
        lowStock: summary.lowStock,
        recentMovements: summary.recentMovements,
        note: "Metrics are computed from authorized tenant-scoped aggregate queries. No sales revenue or valuation metrics are invented.",
      };
      return ok("Inventory dashboard summary.", result);
    } catch (e) { return fail(e); }
  });
}
