import type { Sql } from "./client";

/** Ten fixed questions. The model picks a name; it never supplies SQL. */
export const BUSINESS_QUESTIONS = [
  "monthly_revenue",
  "top_products",
  "best_customers",
  "sales_by_category",
  "order_count_by_month",
  "average_order_value",
  "customer_cities",
  "product_revenue",
  "orders_in_date_range",
  "revenue_by_customer",
] as const;

export type BusinessQuestion = (typeof BUSINESS_QUESTIONS)[number];

export interface QuestionArgs {
  limit?: number;
  year?: number;
  startDate?: string;
  endDate?: string;
}

const BUSINESS_TABLES = ["customers", "categories", "products", "orders", "order_items"];

/** Describe the normalized design, never the data inside it. */
export async function describeSchema(sql: Sql): Promise<Record<string, unknown>[]> {
  return sql`
    SELECT table_name AS "table", column_name AS "column", data_type AS "type",
           is_nullable AS "nullable"
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name IN ('customers','categories','products','orders','order_items')
    ORDER BY table_name, ordinal_position
  `;
}

/** Every question is a fixed, reviewed query with the company bound as a parameter. */
export async function answerBusinessQuestion(
  sql: Sql,
  orgId: string,
  question: BusinessQuestion,
  args: QuestionArgs,
): Promise<Record<string, unknown>[]> {
  const limit = args.limit ?? 10;
  const year = args.year ?? 2026;

  switch (question) {
    case "monthly_revenue":
      return sql`
        SELECT to_char(o.order_date, 'YYYY-MM') AS month,
               round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS revenue
        FROM orders o JOIN order_items oi
          ON oi.org_id = o.org_id AND oi.order_id = o.order_id
        WHERE o.org_id = ${orgId} AND extract(year from o.order_date) = ${year}
        GROUP BY 1 ORDER BY 1`;
    case "top_products":
      return sql`
        SELECT p.name AS product,
               round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS revenue,
               sum(oi.quantity) AS units
        FROM order_items oi JOIN products p
          ON p.org_id = oi.org_id AND p.product_id = oi.product_id
        WHERE oi.org_id = ${orgId}
        GROUP BY p.name ORDER BY revenue DESC LIMIT ${limit}`;
    case "best_customers":
    case "revenue_by_customer":
      return sql`
        SELECT c.name AS customer, c.city AS city,
               round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS revenue
        FROM orders o
        JOIN customers c ON c.org_id = o.org_id AND c.customer_id = o.customer_id
        JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
        WHERE o.org_id = ${orgId}
        GROUP BY c.name, c.city ORDER BY revenue DESC LIMIT ${limit}`;
    case "sales_by_category":
      return sql`
        SELECT cat.name AS category,
               round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS revenue
        FROM order_items oi
        JOIN products p ON p.org_id = oi.org_id AND p.product_id = oi.product_id
        JOIN categories cat ON cat.org_id = p.org_id AND cat.category_id = p.category_id
        WHERE oi.org_id = ${orgId}
        GROUP BY cat.name ORDER BY revenue DESC LIMIT ${limit}`;
    case "order_count_by_month":
      return sql`
        SELECT to_char(order_date, 'YYYY-MM') AS month, count(*) AS orders
        FROM orders WHERE org_id = ${orgId}
        GROUP BY 1 ORDER BY 1`;
    case "average_order_value":
      return sql`
        SELECT round(avg(total)::numeric, 2) AS average_order_value
        FROM (
          SELECT o.order_id, sum(oi.quantity * oi.unit_price) AS total
          FROM orders o JOIN order_items oi
            ON oi.org_id = o.org_id AND oi.order_id = o.order_id
          WHERE o.org_id = ${orgId}
          GROUP BY o.order_id
        ) totals`;
    case "customer_cities":
      return sql`
        SELECT city, count(DISTINCT customer_id) AS customers
        FROM customers WHERE org_id = ${orgId}
        GROUP BY city ORDER BY customers DESC, city LIMIT ${limit}`;
    case "product_revenue":
      return sql`
        SELECT p.name AS product, p.list_price AS list_price,
               round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS revenue
        FROM products p JOIN order_items oi
          ON oi.org_id = p.org_id AND oi.product_id = p.product_id
        WHERE p.org_id = ${orgId}
        GROUP BY p.name, p.list_price ORDER BY revenue DESC LIMIT ${limit}`;
    case "orders_in_date_range":
      return sql`
        SELECT o.order_id, o.order_date, c.name AS customer,
               round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS total
        FROM orders o
        JOIN customers c ON c.org_id = o.org_id AND c.customer_id = o.customer_id
        JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
        WHERE o.org_id = ${orgId}
          AND o.order_date >= ${args.startDate ?? "1900-01-01"}
          AND o.order_date <= ${args.endDate ?? "2100-12-31"}
        GROUP BY o.order_id, o.order_date, c.name
        ORDER BY o.order_date DESC LIMIT ${limit}`;
  }
}

/**
 * Run the same question against the flat spreadsheet and the 3NF tables.
 * The two answers are returned side by side with the anomaly explained.
 */
export async function compareDesigns(
  sql: Sql,
  orgId: string,
): Promise<Record<string, unknown>> {
  const flat = await sql`
    SELECT customer_name AS customer, customer_city AS city,
           round(sum(unit_price * quantity)::numeric, 2) AS revenue
    FROM staging.flat_sales
    WHERE org_id = ${orgId}
    GROUP BY customer_name, customer_city
    ORDER BY revenue DESC LIMIT 10`;

  const normalized = await answerBusinessQuestion(sql, orgId, "best_customers", { limit: 10 });
  const flatCities = new Set(flat.map((row) => String(row.city)));

  return {
    question: "best_customers",
    fromFlatSpreadsheet: flat,
    fromNormalizedTables: normalized,
    anomaly:
      "The flat spreadsheet repeats the customer's city on every line. A customer with two cities appears twice and its revenue is split; the normalized customers table holds one city per customer.",
    distinctCitiesInFlatData: [...flatCities].sort(),
  };
}

export { BUSINESS_TABLES };
