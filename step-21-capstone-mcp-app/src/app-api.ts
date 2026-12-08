import { createAuth, getAuthDb, type AuthEnv } from "./auth";
import { isAdmin, resolveTenant } from "./tenant";
import {
  createProduct,
  createPurchaseOrder,
  createSupplier,
  deactivateProduct,
  getLowStockProducts,
  getReorderSuggestions,
  getProduct,
  getPurchaseOrder,
  getSupplier,
  listProducts,
  listPurchaseOrders,
  listStockLevels,
  listStockMovements,
  listSuppliers,
  recordStockMovement,
  updateProduct,
  updatePurchaseOrder,
  receivePurchaseOrder,
  updateSupplier,
  safeError,
  InventoryError,
} from "./inventory-service";

import { listCustomers, createCustomer, listSalesOrders, getSalesOrder, createSalesOrder, updateSalesOrder, updateSalesOrderStatus, getSalesSummary } from "./sales-service";
import { createBillingPortalSession, createUpgradeCheckoutSession, getBillingPageData, isPaidPlan, type BillingDbEnv, type PaidPlanName } from "./billing";
import { createSalesOrderPayment } from "./payments-service";
import { inviteMember, removeMember } from "./company-tools";
import { askAssistant, getAssistantProvider, sanitizeHistory, type AssistantEnv } from "./assistant";

type Auth = ReturnType<typeof createAuth>;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function errRes(error: unknown): Response {
  const e = safeError(error);
  const status =
    e.code === "FORBIDDEN" ? 403 :
    e.code === "NOT_FOUND" ? 404 :
    e.code === "CONFLICT" ? 409 :
    e.code === "BILLING_NOT_CONFIGURED" ? 503 :
    e.code === "VALIDATION" || e.code === "INVALID_TRANSITION" || e.code === "INSUFFICIENT_STOCK" ? 400 :
    500;
  return json({ ok: false, error: { code: e.code, message: e.message, recoverable: e.recoverable } }, status);
}

async function readJson<T>(request: Request): Promise<T> {
  const ct = request.headers.get("content-type") || "";
  if (request.method !== "GET" && request.method !== "HEAD" && ct && !ct.toLowerCase().includes("application/json")) {
    throw new InventoryError("VALIDATION", "Content-Type must be application/json.", true);
  }
  try { return await request.json() as T; } catch { throw new InventoryError("VALIDATION", "Request body must be valid JSON.", true); }
}

function asString(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}
function asInt(v: unknown): number | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}
function isUuid(v: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
}
function requireUuid(v: string, label: string): string {
  if (!isUuid(v)) throw new InventoryError("VALIDATION", `Invalid ${label}.`, true);
  return v;
}

export async function handleAppApi(request: Request, authEnv: AuthEnv, auth: Auth): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (!path.startsWith("/api/app/")) return null;

  const session = await auth.api.getSession({ headers: request.headers });
  const user = session?.user as { id?: string; email?: string } | undefined;
  if (!session || !user?.id) return json({ ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in is required." } }, 401);

  const tenant = await resolveTenant(getAuthDb(authEnv) as any, user.id);
  if (!tenant) return json({ ok: false, error: { code: "NO_MEMBERSHIP", message: "No authorized organization membership." } }, 403);

  const method = request.method.toUpperCase();
  const parts = path.split("/").filter(Boolean); // ["api","app",...]
  const tail = parts.slice(2); // after api/app

  try {
    // GET /api/app/me
    if (method === "GET" && tail.length === 1 && tail[0] === "me") {
      return json({ ok: true, data: { user: { id: user.id, email: user.email }, orgId: tenant.orgId, role: tenant.role } });
    }

    // PRODUCTS
    if (tail[0] === "products") {
      if (method === "GET" && tail.length === 1) {
        const data = await listProducts(authEnv, tenant, {
          search: asString(url.searchParams.get("search")),
          category: asString(url.searchParams.get("category")),
          limit: asInt(url.searchParams.get("limit")),
          offset: asInt(url.searchParams.get("offset")),
          active: url.searchParams.get("active") === "false" ? false : url.searchParams.get("active") === "all" ? "all" : true,
        } as any);
        return json({ ok: true, data });
      }
      if (method === "POST" && tail.length === 1) {
        const body = await readJson<any>(request);
        const data = await createProduct(authEnv, tenant, body);
        return json({ ok: true, data }, 201);
      }
      if (tail.length === 2) {
        const id = requireUuid(tail[1], 'id');
        if (method === "GET") return json({ ok: true, data: await getProduct(authEnv, tenant, id) });
        if (method === "PATCH") {
          const body = await readJson<any>(request);
          return json({ ok: true, data: await updateProduct(authEnv, tenant, id, body) });
        }
      }
      if (tail.length === 3 && tail[2] === "archive" && method === "POST") {
        return json({ ok: true, data: await deactivateProduct(authEnv, tenant, requireUuid(tail[1], 'product id')) });
      }
    }

    // SUPPLIERS
    if (tail[0] === "suppliers") {
      if (method === "GET" && tail.length === 1) {
        const data = await listSuppliers(authEnv, tenant, { search: asString(url.searchParams.get("search")), limit: asInt(url.searchParams.get("limit")) } as any);
        return json({ ok: true, data });
      }
      if (method === "POST" && tail.length === 1) {
        return json({ ok: true, data: await createSupplier(authEnv, tenant, await readJson<any>(request)) }, 201);
      }
      if (tail.length === 2) {
        const id = requireUuid(tail[1], 'id');
        if (method === "GET") {
          const supplier = await getSupplier(authEnv, tenant, id);
          // include associated POs if supported
          const pos = await listPurchaseOrders(authEnv, tenant, { limit: 50 } as any);
          const supplierPos = (pos as any[]).filter((p) => String(p.supplier_id) === id);
          return json({ ok: true, data: { ...supplier, purchase_orders: supplierPos } });
        }
        if (method === "PATCH") return json({ ok: true, data: await updateSupplier(authEnv, tenant, id, await readJson<any>(request)) });
      }
    }

    // STOCK
    if (tail[0] === "stock") {
      if (method === "GET" && tail.length === 1) {
        const data = await listStockLevels(authEnv, tenant, { productId: asString(url.searchParams.get("productId")), limit: asInt(url.searchParams.get("limit")) } as any);
        return json({ ok: true, data });
      }
    }
    if (tail[0] === "reorder-suggestions" && method === "GET" && tail.length === 1) {
      return json({ ok: true, data: await getReorderSuggestions(authEnv, tenant, { limit: asInt(url.searchParams.get("limit")) }) });
    }
    if (tail[0] === "low-stock" && method === "GET" && tail.length === 1) {
      const data = await getLowStockProducts(authEnv, tenant, { limit: asInt(url.searchParams.get("limit")) } as any);
      return json({ ok: true, data });
    }

    // MOVEMENTS
    if (tail[0] === "stock-movements") {
      if (method === "GET" && tail.length === 1) {
        const data = await listStockMovements(authEnv, tenant, {
          productId: asString(url.searchParams.get("productId")),
          movementType: asString(url.searchParams.get("movementType")),
          limit: asInt(url.searchParams.get("limit")),
        } as any);
        return json({ ok: true, data });
      }
      if (method === "POST" && tail.length === 1) {
        return json({ ok: true, data: await recordStockMovement(authEnv, tenant, await readJson<any>(request)) }, 201);
      }
    }

    // PURCHASE ORDERS
    if (tail[0] === "purchase-orders") {
      if (method === "GET" && tail.length === 1) {
        const data = await listPurchaseOrders(authEnv, tenant, { status: asString(url.searchParams.get("status")), limit: asInt(url.searchParams.get("limit")) } as any);
        return json({ ok: true, data });
      }
      if (method === "POST" && tail.length === 1) {
        return json({ ok: true, data: await createPurchaseOrder(authEnv, tenant, await readJson<any>(request)) }, 201);
      }
      if (tail.length === 2) {
        const id = requireUuid(tail[1], 'id');
        if (method === "GET") return json({ ok: true, data: await getPurchaseOrder(authEnv, tenant, id) });
        if (method === "PATCH") return json({ ok: true, data: await updatePurchaseOrder(authEnv, tenant, { ...(await readJson<any>(request)), poId: id }) });
      }
      if (tail.length === 3 && tail[2] === "receive" && method === "POST") {
        return json({ ok: true, data: await receivePurchaseOrder(authEnv, tenant, requireUuid(tail[1], 'id'), await readJson<any>(request)) });
      }
    }

    // REORDER
    if (tail[0] === "reorder" && method === "POST" && tail.length === 1) {
      const body = await readJson<any>(request);
      // body: { supplierId, items:[{productId, quantity, unitCostCents?}], notes?, expectedAt? }
      const poNumber = asString(body.poNumber) || `REORDER-${Date.now().toString(36).toUpperCase()}`;
      const data = await createPurchaseOrder(authEnv, tenant, {
        supplierId: body.supplierId,
        poNumber,
        expectedAt: body.expectedAt,
        notes: body.notes,
        items: Array.isArray(body.items) ? body.items : [],
      });
      return json({ ok: true, data }, 201);
    }


    // CUSTOMERS
    if (tail[0] === "customers") {
      if (method === "GET" && tail.length === 1) return json({ ok: true, data: await listCustomers(authEnv, tenant, { search: asString(url.searchParams.get("search")), limit: asInt(url.searchParams.get("limit")) }) });
      if (method === "POST" && tail.length === 1) return json({ ok: true, data: await createCustomer(authEnv, tenant, await readJson<any>(request)) }, 201);
    }

    // SALES SUMMARY (real aggregates from customer orders)
    if (tail[0] === "sales-summary" && method === "GET" && tail.length === 1) {
      return json({ ok: true, data: await getSalesSummary(authEnv, tenant, { from: asString(url.searchParams.get("from")), to: asString(url.searchParams.get("to")) }) });
    }

    // SALES ORDERS
    if (tail[0] === "sales-orders") {
      if (method === "GET" && tail.length === 1) return json({ ok: true, data: await listSalesOrders(authEnv, tenant, { status: asString(url.searchParams.get("status")), limit: asInt(url.searchParams.get("limit")) }) });
      if (method === "POST" && tail.length === 1) return json({ ok: true, data: await createSalesOrder(authEnv, tenant, await readJson<any>(request)) }, 201);
      if (tail.length === 2 && method === "GET") return json({ ok: true, data: await getSalesOrder(authEnv, tenant, requireUuid(tail[1], 'id')) });
      if (tail.length === 2 && method === "PATCH") return json({ ok: true, data: await updateSalesOrder(authEnv, tenant, requireUuid(tail[1], 'id'), await readJson<any>(request)) });
      if (tail.length === 3 && tail[2] === "status" && method === "POST") return json({ ok: true, data: await updateSalesOrderStatus(authEnv, tenant, requireUuid(tail[1], 'id'), await readJson<any>(request)) });
      if (tail.length === 3 && tail[2] === "pay" && method === "POST") return json({ ok: true, data: await createSalesOrderPayment(authEnv as BillingDbEnv, tenant, requireUuid(tail[1], 'id')) });
    }
    // AI ASSISTANT (read-only over the company's own data)
    if (tail[0] === "assistant") {
      if (method === "GET" && tail.length === 1) {
        const provider = getAssistantProvider(authEnv as AssistantEnv);
        return json({ ok: true, data: { configured: Boolean(provider), provider: provider?.id ?? null } });
      }
      if (method === "POST" && tail.length === 1) {
        const body = await readJson<any>(request);
        const history = sanitizeHistory(body?.messages);
        if (!history.length) return json({ ok: false, error: { code: "VALIDATION", message: "Send at least one message." } }, 400);
        try {
          const result = await askAssistant(authEnv as AssistantEnv, tenant, history);
          if (!result.configured) {
            return json({ ok: false, error: { code: "AI_NOT_CONFIGURED", message: "No AI provider is configured on this deployment. Add a Workers AI binding or an OPENAI_API_KEY server secret." } }, 503);
          }
          return json({ ok: true, data: result });
        } catch (e) {
          const detail = e instanceof Error ? e.message.slice(0, 300) : "unknown error";
          console.error("assistant.provider_error", { detail });
          return json({ ok: false, error: { code: "AI_PROVIDER_ERROR", message: `The AI provider could not answer: ${detail}` } }, 502);
        }
      }
    }

    // TEAM (members of the signed-in organization)
    if (tail[0] === "team") {
      const authDb = getAuthDb(authEnv);
      if (method === "GET" && tail.length === 1) {
        const rows = await authDb.prepare(
          `SELECT m.id, m."userId", m.role, m."createdAt", u.email, u.name FROM "member" m JOIN "user" u ON u.id = m."userId" WHERE m."organizationId" = ? ORDER BY m."createdAt" ASC`,
        ).bind(tenant.orgId).all();
        return json({ ok: true, data: rows.results });
      }
      if (method === "POST" && tail[1] === "invite" && tail.length === 2) {
        if (!isAdmin(tenant)) return json({ ok: false, error: { code: "FORBIDDEN", message: "Only an owner or admin can invite members." } }, 403);
        const body = await readJson<any>(request);
        const email = asString(body?.email);
        const role = asString(body?.role) || "member";
        if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ ok: false, error: { code: "VALIDATION", message: "A valid email is required." } }, 400);
        if (!["member", "admin", "owner"].includes(role)) return json({ ok: false, error: { code: "VALIDATION", message: "Invalid role." } }, 400);
        const r = await inviteMember(authDb as any, tenant.orgId, email, role, tenant.userId);
        if (r.isError) return json({ ok: false, error: { code: "INVITE_FAILED", message: r.content[0]?.text ?? "Invite failed." } }, 400);
        return json({ ok: true, data: r.structuredContent });
      }
      if (method === "DELETE" && tail[1] === "members" && tail[2] && tail.length === 3) {
        if (!isAdmin(tenant)) return json({ ok: false, error: { code: "FORBIDDEN", message: "Only an owner or admin can remove members." } }, 403);
        const target = tail[2];
        if (target === tenant.userId) return json({ ok: false, error: { code: "VALIDATION", message: "You cannot remove yourself." } }, 400);
        const r = await removeMember(authDb as any, tenant.orgId, target);
        if (r.isError) return json({ ok: false, error: { code: "REMOVE_FAILED", message: r.content[0]?.text ?? "Remove failed." } }, 400);
        return json({ ok: true, data: r.structuredContent });
      }
    }

    // BILLING (plan changes happen only through verified Stripe webhooks)
    if (tail[0] === "billing") {
      if (method === "GET" && tail.length === 1) {
        return json({ ok: true, data: await getBillingPageData(authEnv as BillingDbEnv, tenant) });
      }
      if (method === "POST" && tail[1] === "checkout" && tail.length === 2) {
        const body = await readJson<any>(request);
        const plan = asString(body?.plan);
        if (!plan || !isPaidPlan(plan)) return json({ ok: false, error: { code: "VALIDATION", message: "Choose a paid plan: starter, growth or business." } }, 400);
        try {
          const session = await createUpgradeCheckoutSession(authEnv as BillingDbEnv, tenant, plan as PaidPlanName);
          return json({ ok: true, data: { url: session.url, sessionId: session.sessionId } });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "";
          if (msg === "FORBIDDEN_UPGRADE") return json({ ok: false, error: { code: "FORBIDDEN", message: "Only a company owner or admin can change the plan." } }, 403);
          if (msg === "STRIPE_NOT_CONFIGURED" || msg === "STRIPE_PRICE_NOT_CONFIGURED") return json({ ok: false, error: { code: "BILLING_NOT_CONFIGURED", message: "Billing is not configured on this deployment yet." } }, 503);
          throw e;
        }
      }
      if (method === "POST" && tail[1] === "portal" && tail.length === 2) {
        try {
          const session = await createBillingPortalSession(authEnv as BillingDbEnv, tenant);
          return json({ ok: true, data: { url: session.url } });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "";
          if (msg === "FORBIDDEN_UPGRADE") return json({ ok: false, error: { code: "FORBIDDEN", message: "Only a company owner or admin can manage billing." } }, 403);
          if (msg === "NO_STRIPE_CUSTOMER") return json({ ok: false, error: { code: "NO_SUBSCRIPTION", message: "No Stripe customer exists yet. Complete a Checkout first." } }, 400);
          if (msg === "STRIPE_NOT_CONFIGURED") return json({ ok: false, error: { code: "BILLING_NOT_CONFIGURED", message: "Billing is not configured on this deployment yet." } }, 503);
          throw e;
        }
      }
    }

    return json({ ok: false, error: { code: "NOT_FOUND", message: "API route not found." } }, 404);
  } catch (error) {
    return errRes(error);
  }
}
