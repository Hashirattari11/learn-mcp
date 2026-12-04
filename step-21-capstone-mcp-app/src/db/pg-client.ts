import { neon, neonConfig, type NeonQueryFunction } from "@neondatabase/serverless";
import type { TenantTier } from "../tenant";
import type { UserState, CompanyUsage } from "../durable-objects";

export interface Queryable {
  query(
    text: string,
    params?: unknown[],
  ): Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }>;
  /**
   * Run a callback inside a single database transaction on one connection.
   * Used by forTenant() so that set_config('app.tenant_id', ...) and the
   * tool's queries share one connection/transaction. Implementations that
   * cannot hold a connection (e.g. the fetch-based Neon driver in dev/test)
   * omit this; forTenant() then falls back to sequential statements.
   */
  transaction?<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
}

export interface DbEnv {
  HYPERDRIVE?: { connectionString: string };
  /** Enterprise-tier dedicated database (its own Hyperdrive in production). */
  HYPERDRIVE_ENTERPRISE?: { connectionString: string };
  DEV_NEON_URL?: string;
  /** Auth DB handled via Neon Postgres adapter now; D1 binding removed. */
  /** Per-company settings cache: Workers KV under org:<orgId>:settings. */
  KV?: KVNamespace;
  /** Workers AI binding for embeddings (bge-m3). */
  AI?: { run: (model: string, input: unknown) => Promise<unknown> };
  /** Durable Object namespace for per-user draft/rate-limit state. */
  USER_STATE?: DurableObjectNamespace<UserState>;
  /** Durable Object namespace for per-company monthly usage metering. */
  COMPANY_USAGE?: DurableObjectNamespace<CompanyUsage>;
  /** Stripe test-mode secret key (server-side only). */
  STRIPE_SECRET_KEY?: string;
  /** Stripe webhook signing secret. */
  STRIPE_WEBHOOK_SECRET?: string;
  /** Stripe price IDs for paid plans. */
  STRIPE_PRICE_PRO?: string;
  STRIPE_PRICE_TEAM?: string;
  /** HMAC secret for sealed requestState (confirmations/elicitation). */
  BILLING_REQUEST_STATE_SECRET?: string;
  /** Base URL for this worker (used for upgrade/return URLs). */
  PUBLIC_BASE_URL?: string;
  /** Queue for bulk order imports (Step 13). */
  ORDER_IMPORTS?: Queue<unknown>;
  /** Durable Cloudflare Workflow for year-end sales reports (Step 13). */
  SALES_REPORT_WORKFLOW?: Workflow;
  /** Test/CI: "1"/"true"/"test" selects the deterministic embedder. */
  TEST_EMBEDDER?: string;
  EMBEDDER?: string;
  /** Test-only: inject a queryable to avoid real DB connections. */
  __testDb?: Queryable;
  /** When "true", refuse runtime DB roles with rolsuper or rolbypassrls. */
  REQUIRE_SAFE_DB_ROLE?: string;
}

/**
 * Workers-safe SQL client using Neon's fetch-based serverless driver.
 *
 * Hyperdrive is configured for production pooling (with caching disabled),
 * but `pg` over a TCP socket hangs under workerd, so the runtime path uses
 * the serverless driver against the same connection string. This keeps the
 * endpoint usable in Claude/ChatGPT while Hyperdrive remains available for
 * the production deployment step.
 */
export function createClient(env: DbEnv): Queryable {
  const hyper = env.HYPERDRIVE?.connectionString;
  const useHyperdrive = typeof hyper === "string" && !hyper.includes("placeholder");
  const connectionString = useHyperdrive ? hyper : env.DEV_NEON_URL;
  if (!connectionString) {
    throw new Error(
      "No database connection available. Set HYPERDRIVE (production) or DEV_NEON_URL (local).",
    );
  }

  if (useHyperdrive) {
    // Production path: Hyperdrive pools TCP connections for the `pg` driver.
    // Each query opens its own pooled connection (cheap), but a transaction
    // needs one connection for BEGIN/set_config/queries/COMMIT, so we provide
    // a `transaction` helper that holds a single connection for the whole block.
    const makeQuery = (client: InstanceType<typeof import("pg").Client>) => async (
      text: string,
      params: unknown[] = [],
    ) => {
      const result = await client.query(text, params);
      return { rows: result.rows as Record<string, unknown>[] };
    };
    return {
      query: async (text: string, params: unknown[] = []) => {
        const { Client } = await import("pg");
        const client = new Client({ connectionString });
        await client.connect();
        try {
          const result = await client.query(text, params);
          return { rows: result.rows as Record<string, unknown>[] };
        } finally {
          await client.end();
        }
      },
      transaction: async <T>(fn: (tx: Queryable) => Promise<T>): Promise<T> => {
        const { Client } = await import("pg");
        const client = new Client({ connectionString });
        await client.connect();
        const tx: Queryable = { query: makeQuery(client), transaction: undefined };
        try {
          await client.query("BEGIN");
          const result = await fn(tx);
          await client.query("COMMIT");
          return result;
        } catch (error) {
          try { await client.query("ROLLBACK"); } catch { /* ignore */ }
          throw error;
        } finally {
          await client.end();
        }
      },
    };
  }

  // Fallback: fetch-based Neon driver for environments without Hyperdrive.
  neonConfig.poolQueryViaFetch = true;
  const sql = neon(connectionString);
  return {
    query: async (text: string, params: unknown[] = []) => {
      const rows = await (sql as NeonQueryFunction<false, false>).query(text, params);
      return { rows: rows as Record<string, unknown>[] };
    },
  };
}

/**
 * Tenant router: shared-tier companies use the shared database (Hyperdrive
 * with row-level security); enterprise-tier companies use their own dedicated
 * database. The tool layer never knows which tier it is on.
 */
export async function getTenantClient(env: DbEnv, tier: TenantTier): Promise<Queryable> {
  if (env.__testDb) return env.__testDb;
  if (tier === "enterprise") {
    const connectionString = env.HYPERDRIVE_ENTERPRISE?.connectionString ?? env.DEV_NEON_URL;
    if (!connectionString) {
      throw new Error("Enterprise tenant database is not configured.");
    }
    return createClient({ ...env, HYPERDRIVE: { connectionString } });
  }
  return createClient(env);
}

/**
 * One company per transaction. The value is a bound parameter, and setting
 * it with `true` makes it transaction-local, so a pooled connection can never
 * carry tenant A's setting into tenant B's request.
 */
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
  // Production (pg/Hyperdrive) path: hold one connection for the whole transaction.
  if (typeof client.transaction === "function") {
    return client.transaction(async (tx) => {
      if (opts.requireSafeRole) await assertSafeRuntimeDbRole(tx);
      await tx.query("SELECT set_config('app.tenant_id', $1, true)", [orgId]);
      return fn(tx);
    });
  }
  // Dev/test (Neon serverless HTTP / fake queryable) path: sequential statements.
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
