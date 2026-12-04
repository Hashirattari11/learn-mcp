import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { untrustedDataBlock } from "./security";
import { getTenantClient, forTenant, type DbEnv, type Queryable } from "./db/pg-client";
import {
  claimImportRow,
  createImportRecord,
  getImportForUser,
  listImportRowFailures,
  refreshImportFinished,
  type ImportRecord,
} from "./db/queries";
import { checkWriteLimit, rateLimitError } from "./draft-tools";
import { parseImportCsv, chunkRows, IMPORT_BATCH_ROWS, MAX_CSV_BYTES, MAX_IMPORT_ROWS, type ImportQueueMessage } from "./imports";
import { tenantEnvelope, type TenantContext } from "./tenant";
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

export function registerImportTools(server: McpServer, ctx: TenantContext, env: DbEnv): void {
  server.registerTool(
    "bulk_import_orders",
    {
      title: "Bulk import orders",
      description:
        "Import company orders from CSV in the background. Validates the header and size limits, records an import, splits valid rows into batches of 50, and enqueues them for asynchronous processing. Returns an import ID immediately; use get_import_status to check progress. CSV columns: customer_id, product_id, quantity (required), order_date optional as YYYY-MM-DD. Each row creates one order with one item. Tenant and user are taken from the verified token, never from tool input.",
      inputSchema: {
        csvText: z.string().min(1).max(MAX_CSV_BYTES).describe("CSV text with header row: customer_id,product_id,quantity,order_date(optional)."),
        sourceName: z.string().max(120).optional().describe("Optional label for this import (for your own reference)."),
      },
      outputSchema: {
        result: z.object({
          importId: z.string(),
          status: z.string(),
          totalRows: z.number(),
          acceptedRows: z.number(),
          rejectedRows: z.number(),
          batchesEnqueued: z.number(),
        }),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ csvText, sourceName: _sourceName }) => {
      const limit = await checkWriteLimit(env, ctx);
      if (!limit.allowed) return rateLimitError(limit);

      if (!env.ORDER_IMPORTS) return fail("The import queue is not configured.");

      let parsed;
      try {
        parsed = parseImportCsv(csvText);
      } catch (error) {
        const msg = error instanceof Error ? error.message : "Invalid CSV.";
        return fail(msg.replace(/^CSV_[A-Z_]+:\s*/i, ""));
      }

      const validRows = parsed.rows;
      const preFailed = parsed.errors;
      const totalRows = validRows.length + preFailed.length;
      if (totalRows === 0) return fail("No data rows found.");
      if (totalRows > MAX_IMPORT_ROWS) return fail(`Maximum ${MAX_IMPORT_ROWS} rows per import.`);

      const importId = `imp_${crypto.randomUUID()}`;
      const requestId = crypto.randomUUID();
      const client = await getTenantClient(env, ctx.tier);

      await forTenant(client, ctx.orgId, async (tx) => {
        await createImportRecord(tx, ctx.orgId, importId, ctx.userId, totalRows);
        // Pre-record rows that failed CSV validation so status is honest.
        for (const err of preFailed) {
          await claimImportRow(tx, ctx.orgId, importId, err.rowNumber, "failed", null, "CSV_ROW_INVALID", err.message);
        }
        if (validRows.length === 0) {
          await refreshImportFinished(tx, ctx.orgId, importId);
        }
      });

      const batches = chunkRows(validRows, IMPORT_BATCH_ROWS);
      for (const batch of batches) {
        const message: ImportQueueMessage = {
          ...tenantEnvelope(ctx, requestId),
          importId,
          rows: batch.map((r) => ({
            rowNumber: r.rowNumber,
            customerId: r.customerId,
            productId: r.productId,
            quantity: r.quantity,
            orderDate: r.orderDate,
          })),
        };
        await env.ORDER_IMPORTS.send(message);
      }

      // If all rows were pre-failed, status is already finished.
      const status = validRows.length === 0 ? (preFailed.length > 0 ? "completed_with_errors" : "completed") : "queued";
      const result = {
        importId,
        status,
        totalRows,
        acceptedRows: validRows.length,
        rejectedRows: preFailed.length,
        batchesEnqueued: batches.length,
      };
      return ok(`Import ${importId} queued.`, { result });
    },
  );

  server.registerTool(
    "get_import_status",
    {
      title: "Get import status",
      description:
        "Get the status of a bulk order import started by the current user. Returns rows done, rows failed with reasons, and whether the import is finished. Only imports for the signed-in user's company and user are visible.",
      inputSchema: {
        importId: z.string().min(1).max(120).describe("The import ID returned by bulk_import_orders."),
        failureLimit: z.number().int().min(1).max(50).default(20).describe("Maximum failed rows to return (default 20)."),
      },
      outputSchema: {
        result: z.object({
          importId: z.string(),
          status: z.string(),
          totalRows: z.number(),
          processedRows: z.number(),
          succeededRows: z.number(),
          failedRows: z.number(),
          finished: z.boolean(),
          refusalReason: z.string().nullable(),
          failures: z.array(z.object({
            rowNumber: z.number(),
            errorCode: z.string().nullable(),
            errorMessage: z.string().nullable(),
          })),
          failuresTruncated: z.boolean(),
        }),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ importId, failureLimit }) => {
      const client = await getTenantClient(env, ctx.tier);
      try {
        const data = await forTenant(client, ctx.orgId, async (tx) => {
          const imp = await getImportForUser(tx, ctx.orgId, importId, ctx.userId);
          if (!imp) return null;
          const failures = await listImportRowFailures(tx, ctx.orgId, importId, failureLimit + 1);
          return { imp, failures };
        });
        if (!data) return fail("Import not found.");
        const { imp, failures } = data;
        const truncated = failures.length > failureLimit;
        const shown = failures.slice(0, failureLimit).map((f) => ({
          rowNumber: f.rowNumber,
          errorCode: f.errorCode,
          errorMessage: f.errorMessage,
        }));
        const finished = ["completed", "completed_with_errors", "refused", "failed"].includes(imp.status);
        const result = {
          importId: imp.importId,
          status: imp.status,
          totalRows: imp.totalRows,
          processedRows: imp.processedRows,
          succeededRows: imp.succeededRows,
          failedRows: imp.failedRows,
          finished,
          refusalReason: imp.refusalReason,
          failures: shown,
          failuresTruncated: truncated,
        };
        return ok(`Import ${imp.importId}: ${imp.status}.`, { result, title: "Import status", subtitle: imp.importId, sections: [{ heading: "Progress", items: [`Status: ${imp.status}`, `Rows: ${imp.processedRows}/${imp.totalRows}`, `Succeeded: ${imp.succeededRows}`, `Failed: ${imp.failedRows}`] }] }, { ui: { resourceUri: WIDGET_URIS.report } });
      } catch (err) {
        console.error("get_import_status", err instanceof Error ? err.message : "unknown");
        return fail("The request could not be completed.");
      }
    },
  );
}
