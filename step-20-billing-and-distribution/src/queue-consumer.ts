import { getTenantClient, forTenant, type DbEnv } from "./db/pg-client";
import { resolveTenant } from "./tenant";
import { ensureBillingRow, effectivePlan, isActiveSubscription } from "./billing";
import {
  claimImportRow,
  getImportForConsumer,
  insertImportedOrder,
  markImportProcessing,
  markImportRefused,
  refreshImportFinished,
  type ImportRecord,
} from "./db/queries";
import { importQueueMessageSchema, type ImportQueueMessage } from "./imports";

type QueueEnv = DbEnv & { DB?: D1Database };

function isTransientError(error: unknown): boolean {
  const msg = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /timeout|timed out|network|connection|ECONN|fetch failed|temporar|unavailable|503|502|504|reset|socket|hyperdrive/i.test(msg);
}

async function getMembershipRole(db: D1Database, orgId: string, userId: string): Promise<string | null> {
  const row = await db
    .prepare('SELECT "role" AS role FROM "member" WHERE "organizationId" = ? AND "userId" = ? LIMIT 1')
    .bind(orgId, userId)
    .first<{ role: string }>();
  return row?.role ?? null;
}

function roleMayImportOrders(role: string | null): boolean {
  if (!role) return false;
  // Any current company member may create/import orders (same as create_order).
  const roles = role.split(",").map((r) => r.trim()).filter(Boolean);
  return roles.length > 0;
}

async function refuseImport(env: QueueEnv, orgId: string, importId: string, reason: string): Promise<void> {
  const client = await getTenantClient(env as DbEnv, "shared");
  await forTenant(client, orgId, async (tx) => {
    await markImportRefused(tx, orgId, importId, reason);
  });
}

async function processMessage(message: Message<unknown>, env: QueueEnv): Promise<void> {
  const parsed = importQueueMessageSchema.safeParse(message.body);
  if (!parsed.success) {
    console.error("queue.import.invalid_message", { messageId: message.id, issues: parsed.error.issues.length });
    message.ack(); // poison message - do not retry
    return;
  }
  const payload: ImportQueueMessage = parsed.data;
  const { orgId, userId, importId, rows } = payload;

  // Tenant authorization: re-check membership/role in DB before writing.
  if (!env.DB) throw new Error("DB binding missing");
  const role = await getMembershipRole(env.DB, orgId, userId);
  if (!roleMayImportOrders(role)) {
    await refuseImport(env, orgId, importId, "The user who started this import is no longer a member of this company or lacks permission.");
    message.ack();
    return;
  }

  // Billing/plan check at runtime: stop queued work if subscription is missing/cancelled/not entitled.
  // FAIL CLOSED: never process when entitlement cannot be verified.
  try {
    const client = await getTenantClient(env as DbEnv, "shared");
    const billing = await forTenant(client, orgId, async (tx) => ensureBillingRow(tx, orgId));
    // Free plan is allowed. Paid plans require active/trialing subscription.
    if (billing.plan !== "free" && !isActiveSubscription(billing.subscription_status)) {
      await refuseImport(env, orgId, importId, "The company's subscription is not active. Queued import stopped at runtime plan check.");
      message.ack();
      return;
    }
    if (String(billing.subscription_status) === "canceled") {
      await refuseImport(env, orgId, importId, "The company's subscription was canceled. Queued import stopped at runtime plan check.");
      message.ack();
      return;
    }
  } catch (err) {
    // Do not process and do not ack/discard: retry until entitlement can be verified.
    console.error("queue.import.billing_check_failed", { importId, orgId, transient: isTransientError(err) });
    message.retry({ delaySeconds: Math.min(60, 10 * Math.max(1, message.attempts)) });
    return;
  }

  const client = await getTenantClient(env as DbEnv, "shared");

  // Check import belongs to this company and is not already refused/terminal-blocked.
  const imp = await forTenant(client, orgId, async (tx) => getImportForConsumer(tx, orgId, importId));
  if (!imp) {
    console.error("queue.import.not_found", { importId, orgId });
    message.ack();
    return;
  }
  if (imp.orgId !== orgId) {
    console.error("queue.import.tenant_mismatch", { importId });
    message.ack();
    return;
  }
  if (imp.status === "refused") {
    message.ack(); // remaining batches after refusal
    return;
  }
  if (imp.status === "completed" || imp.status === "completed_with_errors" || imp.status === "failed") {
    message.ack();
    return;
  }

  await forTenant(client, orgId, async (tx) => markImportProcessing(tx, orgId, importId));

  let transientFailure: unknown = null;
  for (const row of rows) {
    try {
      await forTenant(client, orgId, async (tx) => {
        // Idempotency claim first: if row already recorded, skip.
        // We insert a placeholder? No - claim on success/failure. We need to check if exists.
        const existing = await tx.query(
          `SELECT row_number FROM import_rows WHERE org_id = $1 AND import_id = $2 AND row_number = $3`,
          [orgId, importId, row.rowNumber],
        );
        if ((existing.rowCount ?? existing.rows.length) > 0) return;

        try {
          const deterministicOrderId = `imp-${importId}-r${row.rowNumber}`;
          const orderId = await insertImportedOrder(tx, orgId, {
            customerId: row.customerId,
            productId: row.productId,
            quantity: row.quantity,
            orderDate: row.orderDate,
            orderId: deterministicOrderId,
          });
          await claimImportRow(tx, orgId, importId, row.rowNumber, "succeeded", orderId, null, null);
        } catch (err) {
          const code = err instanceof Error ? err.message : "ROW_FAILED";
          const permanent = ["CUSTOMER_NOT_FOUND", "PRODUCT_NOT_FOUND"].includes(code) || !isTransientError(err);
          if (!permanent) throw err;
          const messageText =
            code === "CUSTOMER_NOT_FOUND" ? "Customer not found for this company."
            : code === "PRODUCT_NOT_FOUND" ? "Product not found for this company."
            : "Row could not be imported.";
          await claimImportRow(tx, orgId, importId, row.rowNumber, "failed", null, code, messageText);
        }
      });
    } catch (err) {
      if (isTransientError(err)) {
        transientFailure = err;
        break; // retry the whole message; already-claimed rows are idempotent
      }
      // Unexpected permanent at row level - record as failed and continue
      try {
        await forTenant(client, orgId, async (tx) => {
          const existing = await tx.query(
            `SELECT row_number FROM import_rows WHERE org_id = $1 AND import_id = $2 AND row_number = $3`,
            [orgId, importId, row.rowNumber],
          );
          if ((existing.rowCount ?? existing.rows.length) > 0) return;
          await claimImportRow(tx, orgId, importId, row.rowNumber, "failed", null, "ROW_FAILED", "Row could not be imported.");
        });
      } catch { /* will be retried next attempt */ }
    }
  }

  await forTenant(client, orgId, async (tx) => refreshImportFinished(tx, orgId, importId));

  if (transientFailure) {
    console.error("queue.import.transient", { importId, messageId: message.id });
    message.retry({ delaySeconds: Math.min(30, 5 * message.attempts) });
    return;
  }

  message.ack();
}

export async function handleImportQueue(batch: MessageBatch<unknown>, env: QueueEnv): Promise<void> {
  for (const message of batch.messages) {
    try {
      await processMessage(message, env);
    } catch (err) {
      if (isTransientError(err)) {
        console.error("queue.import.message_transient", { messageId: message.id });
        message.retry({ delaySeconds: Math.min(60, 10 * message.attempts) });
      } else {
        console.error("queue.import.message_permanent", { messageId: message.id });
        message.ack();
      }
    }
  }
}
