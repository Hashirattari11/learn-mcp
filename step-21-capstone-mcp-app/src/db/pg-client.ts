import { Pool } from "@neondatabase/serverless";
import type { TenantTier } from "../tenant";
import type { UserState, CompanyUsage } from "../durable-objects";

export interface Queryable {
  query(
    text: string,
    params?: unknown[],
  ): Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }>;
  transaction?<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
}

export interface DbEnv {
  HYPERDRIVE?: { connectionString: string };
  HYPERDRIVE_ENTERPRISE?: { connectionString: string };
  DEV_NEON_URL?: string;
  KV?: KVNamespace;
  AI?: { run: (model: string, input: unknown) => Promise<unknown> };
  /** Optional model override for Workers AI. */
  AI_MODEL?: string;
  /** Alternative AI provider for the assistant (server-side secret). */
  OPENAI_API_KEY?: string;
  OPENAI_MODEL?: string;
  USER_STATE?: DurableObjectNamespace<UserState>;
  COMPANY_USAGE?: DurableObjectNamespace<CompanyUsage>;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_PRICE_PRO?: string;
  STRIPE_PRICE_TEAM?: string;
  BILLING_REQUEST_STATE_SECRET?: string;
  PUBLIC_BASE_URL?: string;
  ORDER_IMPORTS?: Queue<unknown>;
  SALES_REPORT_WORKFLOW?: Workflow;
  TEST_EMBEDDER?: string;
  EMBEDDER?: string;
  __testDb?: Queryable;
  REQUIRE_SAFE_DB_ROLE?: string;
}

export function createClient(env: DbEnv): Queryable {
  const hyper = env.HYPERDRIVE?.connectionString;
  const useHyperdrive = typeof hyper === "string" && !hyper.includes("placeholder");
  const connectionString = useHyperdrive ? hyper : env.DEV_NEON_URL;
  if (!connectionString) {
    throw new Error("No database connection available. Set HYPERDRIVE (production) or DEV_NEON_URL (local).");
  }

  // Use @neondatabase/serverless Pool (WebSocket) so transactions hold a single connection.
  // This is required for RLS tenant context (set_config(..., true) is transaction-local).
  const pool = new Pool({ connectionString, max: 1 });

  const makeQuery = (client: { query: (t: string, p?: unknown[]) => Promise<any> }) => async (
    text: string,
    params: unknown[] = [],
  ) => {
    const result = await client.query(text, params);
    return { rows: (result.rows ?? []) as Record<string, unknown>[], rowCount: result.rowCount };
  };

  return {
    query: async (text: string, params: unknown[] = []) => {
      const result = await pool.query(text, params as any[]);
      return { rows: (result.rows ?? []) as Record<string, unknown>[], rowCount: result.rowCount };
    },
    transaction: async <T>(fn: (tx: Queryable) => Promise<T>): Promise<T> => {
      const client = await pool.connect();
      const tx: Queryable = { query: makeQuery(client) };
      try {
        await client.query("BEGIN");
        const result = await fn(tx);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch { /* ignore */ }
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

export async function getTenantClient(env: DbEnv, tier: TenantTier): Promise<Queryable> {
  if (env.__testDb) return env.__testDb;
  if (tier === "enterprise") {
    const connectionString = env.HYPERDRIVE_ENTERPRISE?.connectionString ?? env.DEV_NEON_URL;
    if (!connectionString) throw new Error("Enterprise tenant database is not configured.");
    return createClient({ ...env, HYPERDRIVE: { connectionString } });
  }
  return createClient(env);
}

export async function assertSafeRuntimeDbRole(client: Queryable): Promise<void> {
  const r = await client.query(
    `SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`,
  );
  const row = r.rows[0] as { rolsuper?: boolean; rolbypassrls?: boolean } | undefined;
  if (!row) throw new Error("Unable to verify database role.");
  if (row.rolsuper || row.rolbypassrls) {
    throw new Error("Unsafe database role: application runtime must use a NO-BYPASSRLS, non-superuser role.");
  }
}

export async function forTenant<T>(
  client: Queryable,
  orgId: string,
  fn: (tx: Queryable) => Promise<T>,
  opts: { requireSafeRole?: boolean } = {},
): Promise<T> {
  if (typeof client.transaction === "function") {
    return client.transaction(async (tx) => {
      if (opts.requireSafeRole) await assertSafeRuntimeDbRole(tx);
      await tx.query("SELECT set_config('app.tenant_id', $1, true)", [orgId]);
      return fn(tx);
    });
  }
  await client.query("BEGIN");
  try {
    if (opts.requireSafeRole) await assertSafeRuntimeDbRole(client);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [orgId]);
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
