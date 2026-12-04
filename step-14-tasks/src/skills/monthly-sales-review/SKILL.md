---
name: monthly-sales-review
description: Prepare a monthly sales review for the signed-in company using Stockroom MCP tools and widgets.
---

# Monthly Sales Review

Use this skill when the user asks for a monthly sales review, monthly performance summary, or leadership sales recap.

## Goal

Produce a short, factual monthly sales review for the signed-in company. Use only data returned by company-scoped MCP tools in this server. Do not guess missing numbers.

## Workflow

1. **Identify the period.** If the user names a month or year, use it. If not, ask which month to review before making claims.
2. **Pull summary data.** Call `get_sales_summary` with `groupBy: "month"` for the revenue trend. If useful, also call `get_sales_summary` with `groupBy: "product"` and `groupBy: "customer"` for top contributors.
3. **Pull supporting orders.** Call `list_orders` with `startDate` and `endDate` covering the requested month. Paginate only if needed for the summary; do not dump raw pages into the response.
4. **Use widgets when helpful.** `get_sales_summary` can render the sales chart widget. `list_orders` can render the orders table widget. Use them when the client can display MCP Apps UI; still provide a clear text summary.
5. **Write the review.** Keep it short and business-readable:
   - **Period**: month reviewed.
   - **Headline**: total revenue/orders and direction vs adjacent months when available.
   - **Drivers**: top products/customers/categories only when supported by tool results.
   - **Risks / follow-ups**: only evidence-backed observations.
   - **Recommendations**: practical next actions grounded in the data.
6. **Cite uncertainty.** If data is missing, say what tool result was missing. Never invent targets, margins, or customer intent.

## Tool guidance

- `get_sales_summary` - compact totals by month/product/customer. Preferred first step.
- `list_orders` - supporting order details; use date filters.
- `answer_business_question` - use for specific named questions when it fits exactly.
- `search_sales_policy` - use only if the user asks for policy context; cite passages or abstain.
- `create_order` - never use during a review unless the user explicitly asks to create an order.

## Output style

- Concise, factual, no hype.
- Label currency/units as returned by tools.
- Separate observed facts from recommendations.
