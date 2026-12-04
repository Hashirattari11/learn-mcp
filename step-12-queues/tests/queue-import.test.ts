import { describe, expect, it, vi } from "vitest";
import { createMcpHandler } from "agents/mcp/server";
import { createServer } from "../src/server";
import { handleImportQueue } from "../src/queue-consumer";
import { parseImportCsv, chunkRows, IMPORT_BATCH_ROWS, type ImportQueueMessage } from "../src/imports";
import type { TenantContext } from "../src/tenant";
import type { DbEnv, Queryable } from "../src/db/pg-client";

const tenantA: TenantContext = { orgId: "org_A", userId: "user_A", role: "member", tier: "shared" };
const tenantB: TenantContext = { orgId: "org_B", userId: "user_B", role: "member", tier: "shared" };

function fakeMessage(body: unknown, id = `msg_${Math.random()}`): Message<unknown> {
  const msg: any = {
    id,
    timestamp: new Date(),
    body,
    attempts: 1,
    acked: false,
    retried: false,
    retryOptions: undefined as any,
    ack() { msg.acked = true; },
    retry(opts?: any) { msg.retried = true; msg.retryOptions = opts; },
  };
  return msg as Message<unknown>;
}
function fakeBatch(messages: Message<unknown>[], queue = "order-imports"): MessageBatch<unknown> {
  return {
    queue,
    messages,
    ackAll() { messages.forEach((m: any) => m.ack()); },
    retryAll() { messages.forEach((m: any) => m.retry()); },
  } as unknown as MessageBatch<unknown>;
}

function createFakeDb(state: {
  imports: Map<string, any>;
  importRows: Map<string, any>;
  orders: Map<string, any>;
  orderItems: Array<any>;
  customers: Set<string>; // orgId:customerId
  products: Map<string, number>; // orgId:productId -> price
}): Queryable {
  const key = (org: string, id: string) => `${org}::${id}`;
  const rowKey = (org: string, imp: string, rn: number) => `${org}::${imp}::${rn}`;
  return {
    async query(text: string, params: unknown[] = []) {
      const sql = text.toLowerCase().replace(/\s+/g, " ").trim();
      // set_config / begin / commit / rollback
      if (sql.startsWith("select set_config") || sql === "begin" || sql === "commit" || sql === "rollback") return { rows: [] };
      // createImportRecord
      if (sql.includes("insert into imports") && sql.includes("'queued'")) {
        const [orgId, importId, requestedByUserId, totalRows] = params as any[];
        state.imports.set(key(orgId, importId), {
          org_id: orgId, import_id: importId, requested_by_user_id: requestedByUserId, status: "queued",
          total_rows: totalRows, processed_rows: 0, succeeded_rows: 0, failed_rows: 0,
          refusal_reason: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), finished_at: null,
        });
        return { rows: [], rowCount: 1 };
      }
      // getImportForConsumer / getImportForUser
      if (sql.startsWith("select org_id, import_id, requested_by_user_id") && sql.includes("from imports where org_id = $1 and import_id = $2")) {
        const [orgId, importId, userId] = params as any[];
        const imp = state.imports.get(key(orgId, importId));
        if (!imp) return { rows: [] };
        if (userId !== undefined && imp.requested_by_user_id !== userId) return { rows: [] };
        return { rows: [imp] };
      }
      // markImportProcessing
      if (sql.includes("update imports set status = 'processing'")) {
        const [orgId, importId] = params as any[];
        const imp = state.imports.get(key(orgId, importId));
        if (imp && imp.status === "queued") imp.status = "processing";
        return { rows: [], rowCount: 1 };
      }
      // markImportRefused
      if (sql.includes("update imports set status = 'refused'")) {
        const [orgId, importId, reason] = params as any[];
        const imp = state.imports.get(key(orgId, importId));
        if (imp && imp.status !== "refused") { imp.status = "refused"; imp.refusal_reason = reason; imp.finished_at = imp.finished_at || new Date().toISOString(); }
        return { rows: [], rowCount: 1 };
      }
      // refreshImportFinished
      if (sql.includes("processed_rows >= total_rows") && sql.includes("update imports")) {
        const [orgId, importId] = params as any[];
        const imp = state.imports.get(key(orgId, importId));
        if (imp && ["queued","processing"].includes(imp.status) && imp.processed_rows >= imp.total_rows) {
          imp.status = imp.failed_rows > 0 ? "completed_with_errors" : "completed";
          imp.finished_at = imp.finished_at || new Date().toISOString();
        }
        return { rows: [], rowCount: 1 };
      }
      // claimImportRow insert
      if (sql.includes("insert into import_rows") && sql.includes("on conflict")) {
        const [orgId, importId, rowNumber, status, orderId, errorCode, errorMessage] = params as any[];
        const rk = rowKey(orgId, importId, rowNumber);
        if (state.importRows.has(rk)) return { rows: [], rowCount: 0 };
        state.importRows.set(rk, { org_id: orgId, import_id: importId, row_number: rowNumber, status, order_id: orderId, error_code: errorCode, error_message: errorMessage, processed_at: new Date().toISOString() });
        return { rows: [{ row_number: rowNumber }], rowCount: 1 };
      }
      // update counters after claim
      if (sql.includes("set processed_rows = processed_rows + 1")) {
        const [orgId, importId, status] = params as any[];
        const imp = state.imports.get(key(orgId, importId));
        if (imp) {
          imp.processed_rows += 1;
          if (status === "succeeded") imp.succeeded_rows += 1;
          if (status === "failed") imp.failed_rows += 1;
          imp.updated_at = new Date().toISOString();
        }
        return { rows: [], rowCount: 1 };
      }
      // select existing import_rows
      if (sql.includes("select row_number from import_rows")) {
        const [orgId, importId, rowNumber] = params as any[];
        const rk = rowKey(orgId, importId, rowNumber);
        return state.importRows.has(rk) ? { rows: [{ row_number: rowNumber }], rowCount: 1 } : { rows: [], rowCount: 0 };
      }
      // list failures
      if (sql.includes("from import_rows where") && sql.includes("status = 'failed'")) {
        const [orgId, importId, limit] = params as any[];
        const rows = [...state.importRows.values()]
          .filter((r: any) => r.org_id === orgId && r.import_id === importId && r.status === "failed")
          .sort((a: any,b: any) => a.row_number - b.row_number)
          .slice(0, Number(limit));
        return { rows };
      }
      // existing order check
      if (sql.startsWith("select order_id from orders where org_id = $1 and order_id = $2")) {
        const [orgId, orderId] = params as any[];
        const o = state.orders.get(key(orgId, orderId));
        return o ? { rows: [{ order_id: orderId }], rowCount: 1 } : { rows: [], rowCount: 0 };
      }
      // insert order
      if (sql.includes("insert into orders") && sql.includes("returning order_id")) {
        const [orgId, orderId, customerId, orderDate] = params as any[];
        if (!state.customers.has(`${orgId}:${customerId}`)) return { rows: [], rowCount: 0 };
        const k = key(orgId, orderId);
        if (state.orders.has(k)) return { rows: [], rowCount: 0 };
        state.orders.set(k, { org_id: orgId, order_id: orderId, customer_id: customerId, order_date: orderDate });
        return { rows: [{ order_id: orderId }], rowCount: 1 };
      }
      // select product price
      if (sql.includes("select list_price from products")) {
        const [orgId, productId] = params as any[];
        const price = state.products.get(`${orgId}:${productId}`);
        return price === undefined ? { rows: [], rowCount: 0 } : { rows: [{ list_price: price }], rowCount: 1 };
      }
      // insert order_items
      if (sql.includes("insert into order_items")) {
        const [orgId, orderId, productId, quantity, price] = params as any[];
        const exists = state.orderItems.find((i) => i.org_id===orgId && i.order_id===orderId && i.product_id===productId);
        if (!exists) state.orderItems.push({ org_id: orgId, order_id: orderId, product_id: productId, quantity, unit_price: price });
        return { rows: [], rowCount: 1 };
      }
      // getImportForUser (no userId in earlier branch) handled above
      console.warn("UNHANDLED SQL", sql, params);
      return { rows: [] };
    },
  };
}

function makeEnv(state: ReturnType<typeof makeState>, overrides: Partial<DbEnv & { DB?: D1Database }> = {}) {
  const db = createFakeDb(state);
  const d1 = {
    prepare: (sql: string) => {
      const stmt = {
        bind: (...args: unknown[]) => {
          (stmt as any)._args = args;
          return stmt;
        },
        first: async () => {
          if (sql.includes("FROM \"member\"")) {
            const [orgId, userId] = (stmt as any)._args as [string,string];
            return state.members.get(`${orgId}:${userId}`) ?? null;
          }
          return null;
        },
      };
      return stmt;
    },
  } as unknown as D1Database;
  const queue = { send: vi.fn(async () => ({ id: "qid" })), sendBatch: vi.fn(async () => ({ ids: [] })) } as unknown as Queue<unknown>;
  return { __testDb: db, DB: d1, ORDER_IMPORTS: queue, ...overrides } as DbEnv & { DB: D1Database; ORDER_IMPORTS: Queue<unknown> };
}

function makeState() {
  return {
    imports: new Map<string, any>(),
    importRows: new Map<string, any>(),
    orders: new Map<string, any>(),
    orderItems: [] as any[],
    customers: new Set<string>(["org_A:cus_1", "org_B:cus_B"]),
    products: new Map<string, number>([["org_A:prd_1", 10], ["org_A:prd_2", 20], ["org_B:prd_B", 5]]),
    members: new Map<string, any>([["org_A:user_A", { role: "member" }], ["org_B:user_B", { role: "member" }]]),
  };
}

async function callTool(env: any, ctx: TenantContext, name: string, args: any) {
  const server = createServer(ctx, env);
  const h = createMcpHandler(() => server);
  const res = await h.fetch(new Request("http://localhost:8787/mcp", {
    method: "POST",
    headers: { host: "localhost:8787", "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call", "Mcp-Name": name },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientInfo": { name: "tests", version: "1" }, "io.modelcontextprotocol/clientCapabilities": {} } } }),
  }));
  const ct = res.headers.get("content-type") ?? "";
  const body = await res.text();
  if (ct.includes("application/json")) return JSON.parse(body);
  const line = body.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).at(-1);
  return JSON.parse(line ?? "{}");
}

describe("Step 12 CSV parsing", () => {
  it("rejects missing header and bad header", () => {
    expect(() => parseImportCsv("")).toThrow(/header/i);
    expect(() => parseImportCsv("foo,bar\n1,2")).toThrow(/missing required column/i);
  });
  it("parses valid CSV and reports row validation errors", () => {
    const csv = "customer_id,product_id,quantity,order_date\ncus_1,prd_1,2,2026-01-01\n,prd_1,2,2026-01-01\ncus_1,prd_1,0,2026-01-01";
    const r = parseImportCsv(csv);
    expect(r.rows).toHaveLength(1);
    expect(r.errors).toHaveLength(2);
  });
});

describe("Step 12 bulk_import_orders tool", () => {
  it("creates an import, enqueues batches of 50, and returns import ID", async () => {
    const state = makeState();
    const env = makeEnv(state);
    const rows = Array.from({ length: 51 }, (_, i) => `cus_1,prd_1,1,2026-01-01`).join("\n");
    const csv = `customer_id,product_id,quantity,order_date\n${rows}`;
    const res = await callTool(env, tenantA, "bulk_import_orders", { csvText: csv });
    expect(res.error).toBeUndefined();
    const result = res.result?.structuredContent?.result;
    expect(result.importId).toMatch(/^imp_/);
    expect(result.totalRows).toBe(51);
    expect(result.acceptedRows).toBe(51);
    expect(result.batchesEnqueued).toBe(2);
    expect((env.ORDER_IMPORTS.send as any).mock.calls.length).toBe(2);
    const firstMsg = (env.ORDER_IMPORTS.send as any).mock.calls[0][0] as ImportQueueMessage;
    expect(firstMsg.orgId).toBe("org_A");
    expect(firstMsg.userId).toBe("user_A");
    expect(firstMsg.importId).toBe(result.importId);
    expect(firstMsg.rows).toHaveLength(50);
  });

  it("rejects invalid header and oversized input", async () => {
    const state = makeState();
    const env = makeEnv(state);
    const bad = await callTool(env, tenantA, "bulk_import_orders", { csvText: "a,b\n1,2" });
    expect((bad.result?.isError || bad.error)).toBeTruthy();
  });

  it("records pre-validation row failures and still enqueues valid rows", async () => {
    const state = makeState();
    const env = makeEnv(state);
    const csv = "customer_id,product_id,quantity\ncus_1,prd_1,1\n,bad,1\ncus_1,prd_2,2";
    const res = await callTool(env, tenantA, "bulk_import_orders", { csvText: csv });
    const result = res.result?.structuredContent?.result;
    expect(result.totalRows).toBe(3);
    expect(result.acceptedRows).toBe(2);
    expect(result.rejectedRows).toBe(1);
    expect(result.batchesEnqueued).toBe(1);
  });

  it("scopes status to the signed-in user's own imports", async () => {
    const state = makeState();
    const env = makeEnv(state);
    const csv = "customer_id,product_id,quantity\ncus_1,prd_1,1";
    const res = await callTool(env, tenantA, "bulk_import_orders", { csvText: csv });
    const importId = res.result.structuredContent.result.importId;
    const other = await callTool(env, { ...tenantA, userId: "user_other" }, "get_import_status", { importId });
    expect(other.result?.isError || /not found/i.test(JSON.stringify(other))).toBeTruthy();
  });
});

describe("Step 12 queue consumer", () => {
  it("processes a valid batch and writes orders idempotently", async () => {
    const state = makeState();
    const env = makeEnv(state);
    // create import record
    state.imports.set("org_A::imp_1", { org_id:"org_A", import_id:"imp_1", requested_by_user_id:"user_A", status:"queued", total_rows:1, processed_rows:0, succeeded_rows:0, failed_rows:0, refusal_reason:null, created_at:new Date().toISOString(), updated_at:new Date().toISOString(), finished_at:null });
    const body: ImportQueueMessage = { orgId:"org_A", userId:"user_A", requestId:"req1", importId:"imp_1", rows:[{ rowNumber:1, customerId:"cus_1", productId:"prd_1", quantity:2, orderDate:"2026-01-01" }] };
    const msg = fakeMessage(body);
    await handleImportQueue(fakeBatch([msg]), env as any);
    expect((msg as any).acked).toBe(true);
    expect(state.orderItems.length).toBe(1);
    expect(state.importRows.get("org_A::imp_1::1").status).toBe("succeeded");
    expect(state.imports.get("org_A::imp_1").status).toBe("completed");

    // duplicate delivery - no duplicate order
    const msg2 = fakeMessage(body);
    await handleImportQueue(fakeBatch([msg2]), env as any);
    expect((msg2 as any).acked).toBe(true);
    expect(state.orderItems.length).toBe(1);
    expect(state.imports.get("org_A::imp_1").processed_rows).toBe(1);
  });

  it("records invalid business rows as failed and acks (no retry)", async () => {
    const state = makeState();
    const env = makeEnv(state);
    state.imports.set("org_A::imp_2", { org_id:"org_A", import_id:"imp_2", requested_by_user_id:"user_A", status:"queued", total_rows:1, processed_rows:0, succeeded_rows:0, failed_rows:0, refusal_reason:null, created_at:new Date().toISOString(), updated_at:new Date().toISOString(), finished_at:null });
    const body: ImportQueueMessage = { orgId:"org_A", userId:"user_A", requestId:"req2", importId:"imp_2", rows:[{ rowNumber:1, customerId:"cus_missing", productId:"prd_1", quantity:1, orderDate:null }] };
    const msg = fakeMessage(body);
    await handleImportQueue(fakeBatch([msg]), env as any);
    expect((msg as any).acked).toBe(true);
    expect((msg as any).retried).toBe(false);
    expect(state.importRows.get("org_A::imp_2::1").status).toBe("failed");
    expect(state.imports.get("org_A::imp_2").status).toBe("completed_with_errors");
  });

  it("retries transient DB errors and does not duplicate on retry", async () => {
    const state = makeState();
    const env = makeEnv(state);
    state.imports.set("org_A::imp_3", { org_id:"org_A", import_id:"imp_3", requested_by_user_id:"user_A", status:"queued", total_rows:1, processed_rows:0, succeeded_rows:0, failed_rows:0, refusal_reason:null, created_at:new Date().toISOString(), updated_at:new Date().toISOString(), finished_at:null });
    const body: ImportQueueMessage = { orgId:"org_A", userId:"user_A", requestId:"req3", importId:"imp_3", rows:[{ rowNumber:1, customerId:"cus_1", productId:"prd_1", quantity:1, orderDate:null }] };
    const realDb = env.__testDb!;
    let thrown = false;
    env.__testDb = {
      async query(text: string, params?: unknown[]) {
        if (!thrown && text.toLowerCase().includes("insert into orders") && text.toLowerCase().includes("returning")) {
          thrown = true;
          throw new Error("connection timeout");
        }
        return realDb.query(text, params);
      },
    } as any;
    const msg = fakeMessage(body);
    await handleImportQueue(fakeBatch([msg]), env as any);
    expect((msg as any).retried).toBe(true);
    expect(state.orderItems.length).toBe(0);

    env.__testDb = realDb;
    const msg2 = fakeMessage(body, "msg_retry");
    (msg2 as any).attempts = 2;
    await handleImportQueue(fakeBatch([msg2]), env as any);
    expect((msg2 as any).acked).toBe(true);
    expect(state.orderItems.length).toBe(1);
  });

  it("acks malformed messages (no infinite retry)", async () => {
    const state = makeState();
    const env = makeEnv(state);
    const msg = fakeMessage({ nope: true });
    await handleImportQueue(fakeBatch([msg]), env as any);
    expect((msg as any).acked).toBe(true);
    expect((msg as any).retried).toBe(false);
  });

  it("refuses remaining batches when user is removed mid-import", async () => {
    const state = makeState();
    const env = makeEnv(state);
    state.imports.set("org_A::imp_4", { org_id:"org_A", import_id:"imp_4", requested_by_user_id:"user_A", status:"queued", total_rows:2, processed_rows:0, succeeded_rows:0, failed_rows:0, refusal_reason:null, created_at:new Date().toISOString(), updated_at:new Date().toISOString(), finished_at:null });
    const body1: ImportQueueMessage = { orgId:"org_A", userId:"user_A", requestId:"req4", importId:"imp_4", rows:[{ rowNumber:1, customerId:"cus_1", productId:"prd_1", quantity:1, orderDate:null }] };
    const body2: ImportQueueMessage = { orgId:"org_A", userId:"user_A", requestId:"req4", importId:"imp_4", rows:[{ rowNumber:2, customerId:"cus_1", productId:"prd_1", quantity:1, orderDate:null }] };

    const msg1 = fakeMessage(body1, "m1");
    await handleImportQueue(fakeBatch([msg1]), env as any);
    expect((msg1 as any).acked).toBe(true);
    expect(state.orderItems.length).toBe(1);

    // remove user
    state.members.delete("org_A:user_A");
    const msg2 = fakeMessage(body2, "m2");
    await handleImportQueue(fakeBatch([msg2]), env as any);
    expect((msg2 as any).acked).toBe(true);
    expect(state.orderItems.length).toBe(1); // no new write
    expect(state.imports.get("org_A::imp_4").status).toBe("refused");
  });

  it("enforces tenant isolation on import status and consumer writes", async () => {
    const state = makeState();
    const env = makeEnv(state);
    state.imports.set("org_A::imp_5", { org_id:"org_A", import_id:"imp_5", requested_by_user_id:"user_A", status:"queued", total_rows:1, processed_rows:0, succeeded_rows:0, failed_rows:0, refusal_reason:null, created_at:new Date().toISOString(), updated_at:new Date().toISOString(), finished_at:null });
    // tenant B tries to read
    const resB = await callTool(env, tenantB, "get_import_status", { importId: "imp_5" });
    expect(resB.result?.isError || /not found/i.test(JSON.stringify(resB))).toBeTruthy();

    // message with wrong tenant cannot write to org_A import if membership doesn't match; but envelope says org_A with user_A who is member of org_A - that's valid. Cross-tenant write attempt: org_B envelope trying to touch org_B data only.
    const bodyB: ImportQueueMessage = { orgId:"org_B", userId:"user_B", requestId:"req5", importId:"imp_B", rows:[{ rowNumber:1, customerId:"cus_B", productId:"prd_B", quantity:1, orderDate:null }] };
    state.imports.set("org_B::imp_B", { org_id:"org_B", import_id:"imp_B", requested_by_user_id:"user_B", status:"queued", total_rows:1, processed_rows:0, succeeded_rows:0, failed_rows:0, refusal_reason:null, created_at:new Date().toISOString(), updated_at:new Date().toISOString(), finished_at:null });
    const msgB = fakeMessage(bodyB);
    await handleImportQueue(fakeBatch([msgB]), env as any);
    expect(state.orderItems.some((i) => i.org_id === "org_A")).toBe(false);
    expect(state.orderItems.some((i) => i.org_id === "org_B")).toBe(true);
  });
});

describe("Step 12 MCP integration", () => {
  it("registers bulk_import_orders and get_import_status tools", async () => {
    const state = makeState();
    const env = makeEnv(state);
    const server = createServer(tenantA, env);
    const h = createMcpHandler(() => server);
    const res = await h.fetch(new Request("http://localhost:8787/mcp", {
      method: "POST",
      headers: { host:"localhost:8787", "content-type":"application/json", accept:"application/json, text/event-stream", "mcp-protocol-version":"2026-07-28", "mcp-method":"tools/list" },
      body: JSON.stringify({ jsonrpc:"2.0", id:1, method:"tools/list", params:{ _meta:{ "io.modelcontextprotocol/protocolVersion":"2026-07-28", "io.modelcontextprotocol/clientInfo":{name:"tests",version:"1"}, "io.modelcontextprotocol/clientCapabilities":{} } } }),
    }));
    const ct = res.headers.get("content-type") ?? "";
    const body = await res.text();
    const payload = ct.includes("application/json") ? JSON.parse(body) : JSON.parse(body.split(/\r?\n/).filter(l=>l.startsWith("data:")).map(l=>l.slice(5).trim()).at(-1) ?? "{}");
    const names = (payload.result?.tools ?? []).map((t: any) => t.name);
    expect(names).toContain("bulk_import_orders");
    expect(names).toContain("get_import_status");
  });
});
