import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { untrustedDataBlock, sealRequestState, verifyRequestState } from "./security";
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
        "Import company orders from CSV in the background. Validates the header and size limits, records an import, splits valid rows into batches of 50, and enqueues them for asynchronous processing. Returns an import ID immediately; use get_import_status to check progress. CSV columns: customer_id, product_id, quantity (required), order_date optional as YYYY-MM-DD. Each row creates one order with one item. Tenant and user are taken from the verified token, never from tool input. Cost confirmation is required before execution (form-mode/elicitation fallback): first call returns input_required with confirmationToken and estimated cost; second call must include confirmationToken.",
      inputSchema: {
        csvText: z.string().min(1).max(MAX_CSV_BYTES).describe("CSV text with header row: customer_id,product_id,quantity,order_date(optional)."),
        sourceName: z.string().max(120).optional().describe("Optional label for this import (for your own reference)."),
        confirmationToken: z.string().max(4000).optional().describe("Sealed confirmation token returned by a prior input_required response. Required to execute expensive import."),
      },
      outputSchema: {
        result: z.object({
          importId: z.string().optional(),
          status: z.string(),
          totalRows: z.number().optional(),
          acceptedRows: z.number().optional(),
          rejectedRows: z.number().optional(),
          batchesEnqueued: z.number().optional(),
          kind: z.string().optional(),
          confirmationToken: z.string().optional(),
          estimatedUsageCost: z.number().optional(),
        }).passthrough(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ csvText, sourceName: _sourceName, confirmationToken }) => {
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

      // Cost confirmation (form-mode / two-call fallback) before expensive import.
      const secret = (env as any).BILLING_REQUEST_STATE_SECRET || (env as any).BETTER_AUTH_SECRET;
      const actionArgs = { csvText, sourceName: _sourceName ?? null };
      if (!confirmationToken) {
        if (!secret) return fail("Confirmation secret is not configured.");
        const token = await sealRequestState(secret, { orgId: ctx.orgId, userId: ctx.userId, tool: "bulk_import_orders", action: "confirm_bulk_import", args: actionArgs, ttlMs: 10 * 60 * 1000 });
        return ok("Confirmation required before bulk import.", {
          kind: "input_required",
          mode: "form",
          status: "input_required",
          tool: "bulk_import_orders",
          message: `Bulk import will process ${totalRows} row(s) (${validRows.length} accepted, ${preFailed.length} invalid). Estimated usage cost: 1 tool call now plus background import processing for your company. Confirm to proceed.`,
          estimatedUsageCost: 1,
          estimatedRows: totalRows,
          acceptedRows: validRows.length,
          rejectedRows: preFailed.length,
          confirmationToken: token,
          elicitation: { mode: "form", fields: [{ name: "confirm", type: "boolean", label: "Proceed with bulk import?" , required: true }] },
          result: { status: "input_required", confirmationToken: token, estimatedRows: totalRows, estimatedUsageCost: 1 },
        });
      }
      if (!secret) return fail("Confirmation secret is not configured.");
      const verified = await verifyRequestState(secret, confirmationToken, { orgId: ctx.orgId, userId: ctx.userId, tool: "bulk_import_orders", action: "confirm_bulk_import", args: actionArgs });
      if (!verified.ok) return fail(`Import confirmation invalid or expired (${verified.reason}). Please retry the import to get a new confirmation token.`);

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
