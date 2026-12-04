import type { AuthDb } from "./db/auth-db";

export type TenantTier = "shared" | "enterprise";

export interface TenantContext {
  orgId: string;
  userId: string;
  role: string;
  tier: TenantTier;
}

/** The company is derived from the verified user, never from a tool argument. */
export async function resolveTenant(
  db: AuthDb,
  userId: string,
): Promise<TenantContext | null> {
  const row = await db
    .prepare(
      'SELECT "organizationId" AS "orgId", "role" AS "role" FROM "member" WHERE "userId" = ? ORDER BY "createdAt" ASC LIMIT 1',
    )
    .bind(userId)
    .first<{ orgId: string; role: string }>();

  const r: any = row;
  const orgId = r?.orgId ?? r?.orgid ?? r?.organizationId;
  const role = r?.role;
  if (!orgId) return null;
  return { orgId, userId, role, tier: "shared" };
}

export function tenantKey(ctx: TenantContext, ...parts: string[]): string {
  return ["org", ctx.orgId, ...parts].join(":");
}

export function tenantObjectName(ctx: TenantContext): string {
  return `org:${ctx.orgId}:user:${ctx.userId}`;
}

export function tenantEnvelope(ctx: TenantContext, requestId: string): {
  orgId: string;
  userId: string;
  requestId: string;
} {
  return { orgId: ctx.orgId, userId: ctx.userId, requestId };
}

export function isAdmin(ctx: TenantContext): boolean {
  const roles = Array.isArray(ctx.role) ? ctx.role : String(ctx.role).split(",");
  return roles.some((role) => role.trim() === "admin" || role.trim() === "owner");
}
