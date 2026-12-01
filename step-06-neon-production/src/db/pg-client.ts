import { neon, neonConfig, type NeonQueryFunction } from "@neondatabase/serverless";

export interface Queryable {
  query(
    text: string,
    params?: unknown[],
  ): Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }>;
}

export interface DbEnv {
  HYPERDRIVE?: { connectionString: string };
  DEV_NEON_URL?: string;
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
 * One company per transaction. The value is a bound parameter, and setting
 * it with `true` makes it transaction-local, so a pooled connection can never
 * carry tenant A's setting into tenant B's request.
 */
export async function forTenant<T>(
  client: Queryable,
  orgId: string,
  fn: (tx: Queryable) => Promise<T>,
): Promise<T> {
  await client.query("BEGIN");
  try {
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [orgId]);
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
