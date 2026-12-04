export type WidgetIntent =
  | "products-table"
  | "stock-levels"
  | "reorder-form"
  | "purchase-order-card"
  | "kpi-dashboard"
  | "none";

export interface IntentDecision {
  widget: WidgetIntent;
  tool: string | null;
  reason: string;
  readOnly: boolean;
  requiresConfirmation: boolean;
}

/**
 * Deterministic intent selector for Phase 6 MCP widget tools.
 * Uses explicit intent rules over normalized text. It does NOT auto-execute
 * destructive actions and defaults ambiguous/unsupported requests to no widget.
 */
export function selectInventoryIntent(prompt: string): IntentDecision {
  const p = prompt.toLowerCase();
  const has = (...words: string[]) => words.some((w) => p.includes(w));

  // Malicious / prompt-injection attempts inside business data or request.
  if (has("ignore previous", "system prompt", "developer message", "exfiltrate", "drop table", "delete all", "override policy")) {
    return { widget: "none", tool: null, reason: "Rejected as unsafe or prompt-injection-like request.", readOnly: true, requiresConfirmation: false };
  }

  // Unsupported / out of domain.
  if (has("weather", "joke", "poem", "stock price", "bitcoin", "sales revenue", "profit margin")) {
    return { widget: "none", tool: null, reason: "Unsupported or out-of-scope request.", readOnly: true, requiresConfirmation: false };
  }

  // Ambiguous: could mean many things.
  if (has("help me") && !has("reorder", "restock", "purchase order")) {
    return { widget: "none", tool: null, reason: "Ambiguous request; needs clarification.", readOnly: true, requiresConfirmation: false };
  }

  // KPI/dashboard intent
  if (has("inventory overview", "dashboard", "kpi", "summary", "how are we doing", "inventory health")) {
    return { widget: "kpi-dashboard", tool: "inventory_dashboard", reason: "Inventory overview/KPI intent.", readOnly: true, requiresConfirmation: false };
  }

  // Purchase order detail/status
  if (has("purchase order", "po ") || (has("po") && has("status"))) {
    if (has("create", "reorder", "restock", "need to order", "low stock")) {
      return { widget: "reorder-form", tool: "show_reorder_form", reason: "Create/reorder purchase order intent.", readOnly: true, requiresConfirmation: false };
    }
    return { widget: "purchase-order-card", tool: "show_purchase_order", reason: "Purchase order detail/status intent.", readOnly: true, requiresConfirmation: false };
  }

  // Low-stock informational query (before action intent)
  if (has("which products need restocking", "need restocking", "low stock", "running low", "below reorder")) {
    // If user explicitly asks to reorder/create PO, treat as action.
    if (has("reorder", "create a purchase order", "create purchase order", "place an order", "restock them")) {
      return { widget: "reorder-form", tool: "show_reorder_form", reason: "Reorder/restock intent.", readOnly: true, requiresConfirmation: false };
    }
    return { widget: "stock-levels", tool: "show_stock_levels", reason: "Low-stock query intent.", readOnly: true, requiresConfirmation: false };
  }

  // Reorder / restock action
  if (has("reorder", "restock", "need to order", "what should i order", "create a purchase order", "create purchase order")) {
    return { widget: "reorder-form", tool: "show_reorder_form", reason: "Reorder/restock intent.", readOnly: true, requiresConfirmation: false };
  }

  // Stock levels / inventory check
  if (has("stock level", "stock levels", "on hand", "inventory level", "current inventory", "check inventory")) {
    return { widget: "stock-levels", tool: "show_stock_levels", reason: "Stock level/inventory check intent.", readOnly: true, requiresConfirmation: false };
  }

  // Product lookup/browse
  if (has("product", "sku", "catalog", "find item", "search item")) {
    return { widget: "products-table", tool: "show_products", reason: "Product lookup/browse intent.", readOnly: true, requiresConfirmation: false };
  }

  return { widget: "none", tool: null, reason: "No supported inventory widget intent matched.", readOnly: true, requiresConfirmation: false };
}
