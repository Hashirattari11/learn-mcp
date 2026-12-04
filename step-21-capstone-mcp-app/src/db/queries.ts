import type { Queryable } from "./pg-client";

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

export interface OrderFilters {
  startDate?: string;
  endDate?: string;
  customerId?: string;
  productId?: string;
  cursor?: string;
  limit: number;
}

export interface OrderInput {
  customerId: string;
  items: Array<{ productId: string; quantity: number }>;
}

const rows = async (db: Queryable, text: string, params: unknown[]) =>
  (await db.query(text, params)).rows;

export async function describeSchema(db: Queryable): Promise<Record<string, unknown>[]> {
  return rows(
    db,
    `SELECT table_name AS "table", column_name AS "column", data_type AS "type",
            is_nullable AS "nullable"
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name IN ('customers','categories','products','orders','order_items')
     ORDER BY table_name, ordinal_position`,
    [],
  );
}

/** Every question is fixed SQL; the company is always a bound parameter. */
export async function answerBusinessQuestion(
  db: Queryable,
  orgId: string,
  question: BusinessQuestion,
  args: QuestionArgs,
): Promise<Record<string, unknown>[]> {
  const limit = args.limit ?? 10;
  const year = args.year ?? 2026;

  switch (question) {
    case "monthly_revenue":
      return rows(db, `SELECT to_char(o.order_date, 'YYYY-MM') AS month,
           round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS revenue
        FROM orders o JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
        WHERE o.org_id = $1 AND extract(year from o.order_date) = $2
        GROUP BY 1 ORDER BY 1`, [orgId, year]);
    case "top_products":
      return rows(db, `SELECT p.name AS product,
           round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS revenue,
           sum(oi.quantity) AS units
        FROM order_items oi JOIN products p ON p.org_id = oi.org_id AND p.product_id = oi.product_id
        WHERE oi.org_id = $1 GROUP BY p.name ORDER BY revenue DESC LIMIT $2`, [orgId, limit]);
    case "best_customers":
    case "revenue_by_customer":
      return rows(db, `SELECT c.name AS customer, c.city AS city,
           round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS revenue
        FROM orders o
        JOIN customers c ON c.org_id = o.org_id AND c.customer_id = o.customer_id
        JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
        WHERE o.org_id = $1 GROUP BY c.name, c.city ORDER BY revenue DESC LIMIT $2`, [orgId, limit]);
    case "sales_by_category":
      return rows(db, `SELECT cat.name AS category,
           round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS revenue
        FROM order_items oi
        JOIN products p ON p.org_id = oi.org_id AND p.product_id = oi.product_id
        JOIN categories cat ON cat.org_id = p.org_id AND cat.category_id = p.category_id
        WHERE oi.org_id = $1 GROUP BY cat.name ORDER BY revenue DESC LIMIT $2`, [orgId, limit]);
    case "order_count_by_month":
      return rows(db, `SELECT to_char(order_date, 'YYYY-MM') AS month, count(*) AS orders
        FROM orders WHERE org_id = $1 GROUP BY 1 ORDER BY 1`, [orgId]);
    case "average_order_value":
      return rows(db, `SELECT round(avg(total)::numeric, 2) AS average_order_value FROM (
          SELECT o.order_id, sum(oi.quantity * oi.unit_price) AS total
          FROM orders o JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
          WHERE o.org_id = $1 GROUP BY o.order_id) totals`, [orgId]);
    case "customer_cities":
      return rows(db, `SELECT city, count(DISTINCT customer_id) AS customers
        FROM customers WHERE org_id = $1 GROUP BY city ORDER BY customers DESC, city LIMIT $2`, [orgId, limit]);
    case "product_revenue":
      return rows(db, `SELECT p.name AS product, p.list_price AS list_price,
           round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS revenue
        FROM products p JOIN order_items oi ON oi.org_id = p.org_id AND oi.product_id = p.product_id
        WHERE p.org_id = $1 GROUP BY p.name, p.list_price ORDER BY revenue DESC LIMIT $2`, [orgId, limit]);
    case "orders_in_date_range":
      return rows(db, `SELECT o.order_id, o.order_date, c.name AS customer,
           round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS total
        FROM orders o
        JOIN customers c ON c.org_id = o.org_id AND c.customer_id = o.customer_id
        JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
        WHERE o.org_id = $1 AND o.order_date >= $2 AND o.order_date <= $3
        GROUP BY o.order_id, o.order_date, c.name ORDER BY o.order_date DESC LIMIT $4`,
        [orgId, args.startDate ?? "1900-01-01", args.endDate ?? "2100-12-31", limit]);
  }
}

function decodeCursor(cursor: string | undefined): { date: string; id: string } | null {
  if (!cursor) return null;
  try {
    const value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as {
      date?: unknown;
      id?: unknown;
    };
    if (typeof value.date === "string" && typeof value.id === "string") {
      return { date: value.date, id: value.id };
    }
  } catch {
    // An invalid cursor is treated as "start from the beginning".
  }
  return null;
}

function encodeCursor(date: string, id: string): string {
  return Buffer.from(JSON.stringify({ date, id }), "utf8").toString("base64url");
}

/** Keyset pagination: small pages, stable ordering, no OFFSET scans. */
export async function listOrders(
  db: Queryable,
  orgId: string,
  filters: OrderFilters,
): Promise<{ items: Record<string, unknown>[]; nextCursor: string | null }> {
  const cursor = decodeCursor(filters.cursor);
  const params: unknown[] = [
    orgId,
    filters.startDate ?? null,
    filters.endDate ?? null,
    filters.customerId ?? null,
    filters.productId ?? null,
    cursor?.date ?? null,
    cursor?.id ?? null,
    filters.limit + 1,
  ];

  const found = await rows(db, `SELECT o.order_id, o.order_date, c.name AS customer,
      round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS total
    FROM orders o
    JOIN customers c ON c.org_id = o.org_id AND c.customer_id = o.customer_id
    JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
    WHERE o.org_id = $1
      AND ($2::date IS NULL OR o.order_date >= $2)
      AND ($3::date IS NULL OR o.order_date <= $3)
      AND ($4::text IS NULL OR c.customer_id = $4)
      AND ($5::text IS NULL OR EXISTS (
        SELECT 1 FROM order_items x
        JOIN products p ON p.org_id = x.org_id AND p.product_id = x.product_id
        WHERE x.org_id = o.org_id AND x.order_id = o.order_id AND p.product_id = $5))
      AND ($6::date IS NULL OR (o.order_date, o.order_id) < ($6::date, $7::text))
    GROUP BY o.order_id, o.order_date, c.name
    ORDER BY o.order_date DESC, o.order_id DESC LIMIT $8`, params);

  const hasMore = found.length > filters.limit;
  const items = found.slice(0, filters.limit);
  const last = items.at(-1);
  const nextCursor =
    hasMore && last
      ? encodeCursor(String(last.order_date), String(last.order_id))
      : null;
  return { items, nextCursor };
}

export type SummaryGroup = "month" | "product" | "customer";

/** Totals only, so responses stay small enough for the model's context. */
export async function salesSummary(
  db: Queryable,
  orgId: string,
  groupBy: SummaryGroup,
): Promise<Record<string, unknown>[]> {
  switch (groupBy) {
    case "month":
      return rows(db, `SELECT to_char(o.order_date, 'YYYY-MM') AS label,
          round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS revenue
        FROM orders o JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
        WHERE o.org_id = $1 GROUP BY 1 ORDER BY 1`, [orgId]);
    case "product":
      return rows(db, `SELECT p.name AS label,
          round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS revenue
        FROM order_items oi JOIN products p ON p.org_id = oi.org_id AND p.product_id = oi.product_id
        WHERE oi.org_id = $1 GROUP BY 1 ORDER BY revenue DESC LIMIT 25`, [orgId]);
    case "customer":
      return rows(db, `SELECT c.name AS label,
          round(sum(oi.quantity * oi.unit_price)::numeric, 2) AS revenue
        FROM orders o
        JOIN customers c ON c.org_id = o.org_id AND c.customer_id = o.customer_id
        JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
        WHERE o.org_id = $1 GROUP BY 1 ORDER BY revenue DESC LIMIT 25`, [orgId]);
  }
}

/**
 * Insert an order and its items in the caller's transaction. Prices come from
 * the current product row and are copied into unit_price, so later catalog
 * changes cannot rewrite history.
 */
export async function insertOrder(
  db: Queryable,
  orgId: string,
  input: OrderInput,
): Promise<string> {
  const orderId = `o-${crypto.randomUUID()}`;
  await db.query(
    `INSERT INTO orders (org_id, order_id, customer_id, order_date)
     SELECT $1, $2, c.customer_id, CURRENT_DATE
     FROM customers c WHERE c.org_id = $1 AND c.customer_id = $3`,
    [orgId, orderId, input.customerId],
  );

  for (const item of input.items) {
    const result = await db.query(
      `SELECT list_price FROM products WHERE org_id = $1 AND product_id = $2`,
      [orgId, item.productId],
    );
    const price = result.rows[0]?.list_price;
    if (price === undefined) {
      throw new Error("PRODUCT_NOT_FOUND");
    }
    await db.query(
      `INSERT INTO order_items (org_id, order_id, product_id, quantity, unit_price)
       VALUES ($1, $2, $3, $4, $5)`,
      [orgId, orderId, item.productId, item.quantity, price],
    );
  }
  return orderId;
}

export interface OrderFormData {
  customers: Array<{ customer_id: string; name: string }>;
  products: Array<{ product_id: string; name: string; list_price: number | string }>;
}

export async function listOrderFormData(db: Queryable, orgId: string): Promise<OrderFormData> {
  const customers = await rows(
    db,
    `SELECT customer_id, name FROM customers WHERE org_id = $1 ORDER BY name LIMIT 100`,
    [orgId],
  );
  const products = await rows(
    db,
    `SELECT product_id, name, list_price FROM products WHERE org_id = $1 ORDER BY name LIMIT 100`,
    [orgId],
  );
  return {
    customers: customers.map((c) => ({ customer_id: String(c.customer_id), name: String(c.name) })),
    products: products.map((p) => ({
      product_id: String(p.product_id),
      name: String(p.name),
      list_price: p.list_price as number | string,
    })),
  };
}

export interface CompanySettings {
  orgId: string;
  currency: string | null;
  fiscalYearStart: string | null;
  salesThreshold: number | null;
  playbookSalesTargets: string | null;
  playbookProductTerms: string | null;
  playbookSignOffSteps: string | null;
  playbookUpdatedAt: string | null;
}

export async function getCompanySettings(db: Queryable, orgId: string): Promise<CompanySettings | null> {
  const result = await db.query(
    `SELECT org_id, currency, fiscal_year_start, sales_threshold,
            playbook_sales_targets, playbook_product_terms, playbook_sign_off_steps,
            playbook_updated_at
     FROM company_settings WHERE org_id = $1`,
    [orgId],
  );
  const row = result.rows[0] as
    | {
        org_id: string;
        currency: string | null;
        fiscal_year_start: string | null;
        sales_threshold: number | string | null;
        playbook_sales_targets: string | null;
        playbook_product_terms: string | null;
        playbook_sign_off_steps: string | null;
        playbook_updated_at: string | Date | null;
      }
    | undefined;
  if (!row) return null;
  return {
    orgId: String(row.org_id),
    currency: row.currency ?? null,
    fiscalYearStart: row.fiscal_year_start ?? null,
    salesThreshold: row.sales_threshold === null ? null : Number(row.sales_threshold),
    playbookSalesTargets: row.playbook_sales_targets ?? null,
    playbookProductTerms: row.playbook_product_terms ?? null,
    playbookSignOffSteps: row.playbook_sign_off_steps ?? null,
    playbookUpdatedAt: row.playbook_updated_at ? String(row.playbook_updated_at) : null,
  };
}

export async function compareDesigns(
  db: Queryable,
  orgId: string,
): Promise<Record<string, unknown>> {
  const flat = await rows(db, `SELECT customer_name AS customer, customer_city AS city,
      round(sum(unit_price * quantity)::numeric, 2) AS revenue
    FROM staging.flat_sales WHERE org_id = $1
    GROUP BY customer_name, customer_city ORDER BY revenue DESC LIMIT 10`, [orgId]);
  const normalized = await answerBusinessQuestion(db, orgId, "best_customers", { limit: 10 });
  return {
    question: "best_customers",
    fromFlatSpreadsheet: flat,
    fromNormalizedTables: normalized,
    anomaly:
      "The flat spreadsheet repeats the customer's city on every line, splitting revenue across duplicate cities; the normalized customer has one city.",
    distinctCitiesInFlatData: [...new Set(flat.map((row) => String(row.city)))].sort(),
  };
}

export type ImportStatus = "queued" | "processing" | "completed" | "completed_with_errors" | "refused" | "failed";

export interface ImportRecord {
  orgId: string;
  importId: string;
  requestedByUserId: string;
  status: ImportStatus;
  totalRows: number;
  processedRows: number;
  succeededRows: number;
  failedRows: number;
  refusalReason: string | null;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
}

export interface ImportRowRecord {
  rowNumber: number;
  status: "succeeded" | "failed";
  orderId: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  processedAt: string;
}

function asImport(row: Record<string, unknown>): ImportRecord {
  return {
    orgId: String(row.org_id),
    importId: String(row.import_id),
    requestedByUserId: String(row.requested_by_user_id),
    status: String(row.status) as ImportStatus,
    totalRows: Number(row.total_rows),
    processedRows: Number(row.processed_rows),
    succeededRows: Number(row.succeeded_rows),
    failedRows: Number(row.failed_rows),
    refusalReason: row.refusal_reason === null ? null : String(row.refusal_reason),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    finishedAt: row.finished_at === null ? null : String(row.finished_at),
  };
}

export async function createImportRecord(
  db: Queryable,
  orgId: string,
  importId: string,
  requestedByUserId: string,
  totalRows: number,
): Promise<void> {
  await db.query(
    `INSERT INTO imports (org_id, import_id, requested_by_user_id, status, total_rows)
     VALUES ($1, $2, $3, 'queued', $4)`,
    [orgId, importId, requestedByUserId, totalRows],
  );
}

export async function getImportForUser(
  db: Queryable,
  orgId: string,
  importId: string,
  userId: string,
): Promise<ImportRecord | null> {
  const result = await db.query(
    `SELECT org_id, import_id, requested_by_user_id, status, total_rows, processed_rows, succeeded_rows, failed_rows, refusal_reason, created_at, updated_at, finished_at
     FROM imports WHERE org_id = $1 AND import_id = $2 AND requested_by_user_id = $3`,
    [orgId, importId, userId],
  );
  const row = result.rows[0];
  return row ? asImport(row) : null;
}

export async function getImportForConsumer(
  db: Queryable,
  orgId: string,
  importId: string,
): Promise<ImportRecord | null> {
  const result = await db.query(
    `SELECT org_id, import_id, requested_by_user_id, status, total_rows, processed_rows, succeeded_rows, failed_rows, refusal_reason, created_at, updated_at, finished_at
     FROM imports WHERE org_id = $1 AND import_id = $2`,
    [orgId, importId],
  );
  const row = result.rows[0];
  return row ? asImport(row) : null;
}

export async function listImportRowFailures(
  db: Queryable,
  orgId: string,
  importId: string,
  limit: number,
): Promise<ImportRowRecord[]> {
  const result = await db.query(
    `SELECT row_number, status, order_id, error_code, error_message, processed_at
     FROM import_rows WHERE org_id = $1 AND import_id = $2 AND status = 'failed'
     ORDER BY row_number ASC LIMIT $3`,
    [orgId, importId, limit],
  );
  return result.rows.map((r) => ({
    rowNumber: Number(r.row_number),
    status: "failed" as const,
    orderId: r.order_id === null ? null : String(r.order_id),
    errorCode: r.error_code === null ? null : String(r.error_code),
    errorMessage: r.error_message === null ? null : String(r.error_message),
    processedAt: String(r.processed_at),
  }));
}

export async function markImportProcessing(db: Queryable, orgId: string, importId: string): Promise<void> {
  await db.query(
    `UPDATE imports SET status = 'processing', updated_at = now()
     WHERE org_id = $1 AND import_id = $2 AND status = 'queued'`,
    [orgId, importId],
  );
}

export async function markImportRefused(db: Queryable, orgId: string, importId: string, reason: string): Promise<void> {
  await db.query(
    `UPDATE imports SET status = 'refused', refusal_reason = $3, updated_at = now(), finished_at = COALESCE(finished_at, now())
     WHERE org_id = $1 AND import_id = $2 AND status NOT IN ('refused')`,
    [orgId, importId, reason],
  );
}

export async function claimImportRow(
  db: Queryable,
  orgId: string,
  importId: string,
  rowNumber: number,
  status: "succeeded" | "failed",
  orderId: string | null,
  errorCode: string | null,
  errorMessage: string | null,
): Promise<boolean> {
  const result = await db.query(
    `INSERT INTO import_rows (org_id, import_id, row_number, status, order_id, error_code, error_message)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (org_id, import_id, row_number) DO NOTHING
     RETURNING row_number`,
    [orgId, importId, rowNumber, status, orderId, errorCode, errorMessage],
  );
  if ((result.rowCount ?? result.rows.length) === 0) return false;
  await db.query(
    `UPDATE imports
     SET processed_rows = processed_rows + 1,
         succeeded_rows = succeeded_rows + CASE WHEN $3 = 'succeeded' THEN 1 ELSE 0 END,
         failed_rows = failed_rows + CASE WHEN $3 = 'failed' THEN 1 ELSE 0 END,
         updated_at = now()
     WHERE org_id = $1 AND import_id = $2`,
    [orgId, importId, status],
  );
  return true;
}

export async function refreshImportFinished(db: Queryable, orgId: string, importId: string): Promise<void> {
  await db.query(
    `UPDATE imports
     SET status = CASE
           WHEN failed_rows > 0 THEN 'completed_with_errors'
           ELSE 'completed'
         END,
         finished_at = COALESCE(finished_at, now()),
         updated_at = now()
     WHERE org_id = $1 AND import_id = $2
       AND status IN ('queued', 'processing')
       AND processed_rows >= total_rows`,
    [orgId, importId],
  );
}

export async function insertImportedOrder(
  db: Queryable,
  orgId: string,
  input: { customerId: string; productId: string; quantity: number; orderDate: string | null; orderId: string },
): Promise<string> {
  const orderId = input.orderId;
  const orderDate = input.orderDate ?? new Date().toISOString().slice(0, 10);

  // Idempotent: if this deterministic order already exists, treat as success.
  const existing = await db.query(
    `SELECT order_id FROM orders WHERE org_id = $1 AND order_id = $2`,
    [orgId, orderId],
  );
  if ((existing.rowCount ?? existing.rows.length) > 0) return orderId;

  const inserted = await db.query(
    `INSERT INTO orders (org_id, order_id, customer_id, order_date)
     SELECT $1, $2, c.customer_id, $4::date
     FROM customers c WHERE c.org_id = $1 AND c.customer_id = $3
     ON CONFLICT (org_id, order_id) DO NOTHING
     RETURNING order_id`,
    [orgId, orderId, input.customerId, orderDate],
  );
  if ((inserted.rowCount ?? inserted.rows.length) === 0) {
    // Either customer missing or conflict happened concurrently; check conflict first.
    const conflicted = await db.query(`SELECT order_id FROM orders WHERE org_id = $1 AND order_id = $2`, [orgId, orderId]);
    if ((conflicted.rowCount ?? conflicted.rows.length) > 0) return orderId;
    throw new Error("CUSTOMER_NOT_FOUND");
  }
  const product = await db.query(
    `SELECT list_price FROM products WHERE org_id = $1 AND product_id = $2`,
    [orgId, input.productId],
  );
  const price = product.rows[0]?.list_price;
  if (price === undefined) {
    throw new Error("PRODUCT_NOT_FOUND");
  }
  await db.query(
    `INSERT INTO order_items (org_id, order_id, product_id, quantity, unit_price)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (org_id, order_id, product_id) DO NOTHING`,
    [orgId, orderId, input.productId, input.quantity, price],
  );
  return orderId;
}
