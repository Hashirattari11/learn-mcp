import { z } from "zod";
import type { Queryable } from "./db/pg-client";

export const IMPORT_QUEUE_NAME = "step14-order-imports";
export const IMPORT_DLQ_NAME = "step14-order-imports-dlq";
export const IMPORT_BATCH_ROWS = 50;
export const MAX_CSV_BYTES = 256 * 1024;
export const MAX_IMPORT_ROWS = 500;

export const CSV_HEADER = ["customer_id", "product_id", "quantity", "order_date"] as const;
export const REQUIRED_CSV_HEADER = ["customer_id", "product_id", "quantity"] as const;

export type ImportStatus = "queued" | "processing" | "completed" | "completed_with_errors" | "refused" | "failed";
export type ImportRowStatus = "succeeded" | "failed";

export interface ImportEnvelope {
  orgId: string;
  userId: string;
  requestId: string;
  importId: string;
}

export interface ImportRowMessage {
  rowNumber: number;
  customerId: string;
  productId: string;
  quantity: number;
  orderDate: string | null;
}

export interface ImportQueueMessage extends ImportEnvelope {
  rows: ImportRowMessage[];
}

export const importRowMessageSchema = z.object({
  rowNumber: z.number().int().min(1),
  customerId: z.string().min(1).max(100),
  productId: z.string().min(1).max(100),
  quantity: z.number().int().min(1).max(10000),
  orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
});

export const importQueueMessageSchema = z.object({
  orgId: z.string().min(1),
  userId: z.string().min(1),
  requestId: z.string().min(1),
  importId: z.string().min(1),
  rows: z.array(importRowMessageSchema).min(1).max(IMPORT_BATCH_ROWS),
});

export interface ParsedCsvRow {
  rowNumber: number;
  customerId: string;
  productId: string;
  quantity: number;
  orderDate: string | null;
}

export interface CsvParseResult {
  rows: ParsedCsvRow[];
  errors: Array<{ rowNumber: number; message: string }>;
}

/** Minimal CSV parser for simple, unquoted comma-separated values. */
function splitCsvLine(line: string): string[] {
  // Support simple quoted fields ("a,b") minimally; no newlines inside quotes in this format.
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseImportCsv(csvText: string): CsvParseResult {
  if (Buffer.byteLength(csvText, "utf8") > MAX_CSV_BYTES) {
    throw new Error(`CSV_TOO_LARGE: maximum ${MAX_CSV_BYTES} bytes`);
  }
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  if (lines.length === 0) throw new Error("CSV_EMPTY: CSV must include a header row");

  const header = splitCsvLine(lines[0]!).map((h) => h.trim().toLowerCase());
  const required = [...REQUIRED_CSV_HEADER];
  for (const col of required) {
    if (!header.includes(col)) throw new Error(`CSV_BAD_HEADER: missing required column "${col}"`);
  }
  const allowed = new Set(CSV_HEADER);
  for (const col of header) {
    if (!allowed.has(col as (typeof CSV_HEADER)[number])) {
      throw new Error(`CSV_BAD_HEADER: unknown column "${col}"`);
    }
  }

  const idx = (name: string) => header.indexOf(name);
  const cIdx = idx("customer_id");
  const pIdx = idx("product_id");
  const qIdx = idx("quantity");
  const dIdx = idx("order_date");

  const rows: ParsedCsvRow[] = [];
  const errors: Array<{ rowNumber: number; message: string }> = [];
  const dataLines = lines.slice(1);
  if (dataLines.length > MAX_IMPORT_ROWS) {
    throw new Error(`CSV_TOO_MANY_ROWS: maximum ${MAX_IMPORT_ROWS} rows`);
  }
  if (dataLines.length === 0) throw new Error("CSV_EMPTY: no data rows found");

  for (let i = 0; i < dataLines.length; i++) {
    const rowNumber = i + 1; // 1-based data row number
    const cols = splitCsvLine(dataLines[i]!);
    const customerId = (cols[cIdx] ?? "").trim();
    const productId = (cols[pIdx] ?? "").trim();
    const quantityRaw = (cols[qIdx] ?? "").trim();
    const dateRaw = dIdx >= 0 ? (cols[dIdx] ?? "").trim() : "";

    if (!customerId) { errors.push({ rowNumber, message: "customer_id is required" }); continue; }
    if (!productId) { errors.push({ rowNumber, message: "product_id is required" }); continue; }
    const quantity = Number(quantityRaw);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10000) {
      errors.push({ rowNumber, message: "quantity must be an integer between 1 and 10000" });
      continue;
    }
    let orderDate: string | null = null;
    if (dateRaw) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) {
        errors.push({ rowNumber, message: "order_date must be YYYY-MM-DD" });
        continue;
      }
      orderDate = dateRaw;
    }
    rows.push({ rowNumber, customerId, productId, quantity, orderDate });
  }
  return { rows, errors };
}

export function chunkRows<T>(rows: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}
