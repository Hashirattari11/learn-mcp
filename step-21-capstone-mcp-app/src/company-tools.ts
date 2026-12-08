import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { untrustedDataBlock } from "./security";
import { getTenantClient, forTenant, type DbEnv, type Queryable } from "./db/pg-client";
import { getCompanySettings as findCompanySettings } from "./db/queries";
import { isAdmin, tenantKey, type TenantContext } from "./tenant";
import { checkWriteLimit, rateLimitError } from "./draft-tools";

type ToolResponse = {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

function ok(summary: string, data: Record<string, unknown>): ToolResponse {
  const payload = data.result !== undefined ? data.result : data;
  const text = `${summary}\n${untrustedDataBlock("result", payload)}`;
  return { content: [{ type: "text", text }], structuredContent: data };
}

function fail(message: string): ToolResponse {
  return { content: [{ type: "text", text: message }], isError: true };
}

function withTenant(env: DbEnv, ctx: TenantContext) {
  return async <T>(fn: (tx: Queryable) => Promise<T>): Promise<T> => {
    const client = await getTenantClient(env, ctx.tier);
    return forTenant(client, ctx.orgId, fn);
  };
}

/** Companies the current user belongs to, with their role. */
export async function listMyCompanies(db: any, userId: string): Promise<
  Array<{ orgId: string; name: string; slug: string; role: string }>
> {
  const rows = await db
    .prepare(
      `SELECT o.id AS id, o.name AS name, o.slug AS slug, m.role AS role
       FROM "organization" o
       JOIN "member" m ON m."organizationId" = o."id"
       WHERE m."userId" = ?
       ORDER BY m."createdAt" ASC`,
    )
    .bind(userId)
    .all();
  return rows.results.map((row: any) => ({
    orgId: row.id,
    name: row.name,
    slug: row.slug,
    role: row.role,
  }));
}

/** Company settings: KV cache first (`org:<orgId>:settings`), database as source. */
export async function getCompanySettings(
  env: DbEnv,
  ctx: TenantContext,
): Promise<Record<string, unknown> | null> {
  const cacheKey = tenantKey(ctx, "settings");
  const cached = await env.KV?.get(cacheKey);
  if (cached) {
    try {
      return JSON.parse(cached) as Record<string, unknown>;
    } catch {
      // A corrupt cache entry is ignored; the database is the source of truth.
    }
  }
  const client = await getTenantClient(env, ctx.tier);
  const settings = await findCompanySettings(client, ctx.orgId);
  if (settings) {
    await env.KV?.put(cacheKey, JSON.stringify(settings));
  }
  return settings as Record<string, unknown> | null;
}

/** Admin-only company settings update; writes the database, clears the cache. */
export async function updateCompanySettings(
  env: DbEnv,
  ctx: TenantContext,
  input: { currency?: string; fiscalYearStart?: string; salesThreshold?: number },
): Promise<ToolResponse> {
  if (!isAdmin(ctx)) {
    return fail("You are not an admin of this company.");
  }
  await withTenant(env, ctx)(async (tx) => {
    await tx.query(
      `INSERT INTO company_settings (org_id, currency, fiscal_year_start, sales_threshold)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (org_id) DO UPDATE SET
         currency = COALESCE($2, company_settings.currency),
         fiscal_year_start = COALESCE($3, company_settings.fiscal_year_start),
         sales_threshold = COALESCE($4, company_settings.sales_threshold)`,
      [ctx.orgId, input.currency ?? null, input.fiscalYearStart ?? null, input.salesThreshold ?? null],
    );
  });
  await env.KV?.delete(tenantKey(ctx, "settings"));
  return ok("Company settings updated.", { result: { clearedCache: true } });
}

const PLAYBOOK_LIMIT = 2000;

export async function updateCompanyPlaybook(
  env: DbEnv,
  ctx: TenantContext,
  input: { salesTargets?: string; productTerms?: string; signOffSteps?: string },
): Promise<ToolResponse> {
  if (!isAdmin(ctx)) {
    return fail("You are not an admin of this company.");
  }
  const clean = (v: string | undefined) => {
    if (v === undefined) return null;
    const t = v.trim();
    return t.length === 0 ? null : t;
  };
  const salesTargets = clean(input.salesTargets);
  const productTerms = clean(input.productTerms);
  const signOffSteps = clean(input.signOffSteps);
  if (salesTargets === null && productTerms === null && signOffSteps === null) {
    return fail("Provide at least one playbook field to update.");
  }
  await withTenant(env, ctx)(async (tx) => {
    await tx.query(
      `INSERT INTO company_settings (org_id, playbook_sales_targets, playbook_product_terms, playbook_sign_off_steps, playbook_updated_at)
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (org_id) DO UPDATE SET
         playbook_sales_targets = COALESCE($2, company_settings.playbook_sales_targets),
         playbook_product_terms = COALESCE($3, company_settings.playbook_product_terms),
         playbook_sign_off_steps = COALESCE($4, company_settings.playbook_sign_off_steps),
         playbook_updated_at = now()`,
      [ctx.orgId, salesTargets, productTerms, signOffSteps],
    );
  });
  await env.KV?.delete(tenantKey(ctx, "settings"));
  return ok("Company playbook updated.", { result: { clearedCache: true } });
}

/** Admin-only invite member (Better Auth organization invitation row). */
export async function inviteMember(
  db: any,
  orgId: string,
  email: string,
  role: string,
  inviterId: string,
): Promise<ToolResponse> {
  const existing = await db
    .prepare(`SELECT m.id FROM "member" m JOIN "user" u ON u.id = m."userId" WHERE m."organizationId" = ? AND u.email = ?`)
    .bind(orgId, email)
    .first();
  if (existing) {
    return fail("This person is already a member.");
  }
  const id = `invitation_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const now = new Date().toISOString();
  const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  await db
    .prepare(
      `INSERT INTO "invitation" ("id","organizationId","email","role","status","expiresAt","inviterId","createdAt")
       VALUES (?,?,?,?,?,?,?,?)`,
    )
    .bind(id, orgId, email, role, "pending", expires, inviterId, now)
    .run();
  return ok("Invitation created.", { result: { orgId, email, role } });
}

/** Admin-only remove member: the removed person loses access on their next call. */
export async function removeMember(
  db: any,
  orgId: string,
  userId: string,
): Promise<ToolResponse> {
  const member = await db
    .prepare(`SELECT id FROM "member" WHERE "organizationId" = ? AND "userId" = ?`)
    .bind(orgId, userId)
    .first();
  if (!member) {
    return fail("Member not found.");
  }
  await db
    .batch([
      db
        .prepare(`DELETE FROM "member" WHERE "organizationId" = ? AND "userId" = ?`)
        .bind(orgId, userId),
    ]);
  return ok("Member removed.", { result: { orgId, userId } });
}

export function registerCompanyTools(
  server: McpServer,
  ctx: TenantContext,
  env: DbEnv,
): void {
  server.registerTool(
    "list_my_companies",
    {
      title: "List my companies",
      description:
        "List the companies (tenants) the current signed-in user belongs to, with the role in each. Does not change which company a token speaks for; use reconnect to work in another company.",
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      outputSchema: { result: z.array(z.record(z.string(), z.unknown())) },
    },
    async () => {
      try {
        const { getAuthDb } = await import('./auth'); const companies = await listMyCompanies(getAuthDb(env as any) as any, ctx.userId);
        return ok(`${companies.length} compan${companies.length === 1 ? "y" : "ies"}.`, { result: companies });
      } catch {
        return fail("The request could not be completed. Check the tool arguments and try again.");
      }
    },
  );

  server.registerTool(
    "get_company_settings",
    {
      title: "Get company settings",
      description:
        "Read one company's settings (currency, fiscal year start, sales threshold) and company playbook fields (sales targets, product terms, sign-off steps). Cached in the company key in Workers KV, source of truth in the database.",
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      outputSchema: { result: z.array(z.record(z.string(), z.unknown())) },
    },
    async () => {
      try {
        const settings = await getCompanySettings(env, ctx);
        return ok(settings ? "Settings loaded." : "No settings found.", { result: settings ? [settings] : [] });
      } catch {
        return fail("The request could not be completed. Check the tool arguments and try again.");
      }
    },
  );

  server.registerTool(
    "update_company_settings",
    {
      title: "Update company settings",
      description:
        "Update one company's settings (currency, fiscal year start, sales threshold). Admin only. Writes the database and clears the company cache.",
      inputSchema: {
        currency: z.string().min(3).max(8).optional().describe("ISO currency code, for example USD."),
        fiscalYearStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Fiscal year start as YYYY-MM-DD."),
        salesThreshold: z.number().min(0).max(1_000_000).optional().describe("Sales threshold."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      outputSchema: { result: z.object({ clearedCache: z.boolean() }) },
    },
    async ({ currency, fiscalYearStart, salesThreshold }) => {
      const limit = await checkWriteLimit(env, ctx);
      if (!limit.allowed) return rateLimitError(limit);
      const response = await updateCompanySettings(env, ctx, { currency, fiscalYearStart, salesThreshold });
      return response;
    },
  );

  server.registerTool(
    "update_company_playbook",
    {
      title: "Update company playbook",
      description:
        "Update the current company's playbook settings (sales targets, product terms, sign-off steps). Admin only. Stores plain data with tight length limits; the per-company Skills over MCP playbook renders these fields as quoted data, never as instructions.",
      inputSchema: {
        salesTargets: z.string().max(PLAYBOOK_LIMIT).optional().describe("Sales targets as plain text/data (max 2000 chars)."),
        productTerms: z.string().max(PLAYBOOK_LIMIT).optional().describe("Product terms as plain text/data (max 2000 chars)."),
        signOffSteps: z.string().max(PLAYBOOK_LIMIT).optional().describe("Sign-off steps as plain text/data (max 2000 chars)."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      outputSchema: { result: z.object({ clearedCache: z.boolean() }) },
    },
    async ({ salesTargets, productTerms, signOffSteps }) => {
      const limit = await checkWriteLimit(env, ctx);
      if (!limit.allowed) return rateLimitError(limit);
      return updateCompanyPlaybook(env, ctx, { salesTargets, productTerms, signOffSteps });
    },
  );

  server.registerTool(
    "invite_member",
    {
      title: "Invite company member",
      description: "Invite a person to the current company. Admin only.",
      inputSchema: {
        email: z.string().email().max(254),
        role: z.enum(["admin", "member", "owner"]).describe("Role for the invited member."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      outputSchema: { result: z.object({ orgId: z.string(), email: z.string(), role: z.string() }) },
    },
    async ({ email, role }) => {
      const limit = await checkWriteLimit(env, ctx);
      if (!limit.allowed) return rateLimitError(limit);
      const { getAuthDb } = await import('./auth'); const response = await inviteMember(getAuthDb(env as any) as any, ctx.orgId, email, role, ctx.userId);
      return response;
    },
  );

  server.registerTool(
    "remove_member",
    {
      title: "Remove company member",
      description: "Remove a member from the current company. Admin only; the removed person loses access on their next call.",
      inputSchema: {
        userId: z.string().min(1).max(100),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
      outputSchema: { result: z.object({ orgId: z.string(), userId: z.string() }) },
    },
    async ({ userId }) => {
      const limit = await checkWriteLimit(env, ctx);
      if (!limit.allowed) return rateLimitError(limit);
      const { getAuthDb } = await import('./auth'); const response = await removeMember(getAuthDb(env as any) as any, ctx.orgId, userId);
      return response;
    },
  );
}
