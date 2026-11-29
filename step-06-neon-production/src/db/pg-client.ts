import type { Client as PgClient } from "pg";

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
 * Production uses Hyperdrive's pooled connection and the least-privilege
 * connector role. Local development and tests use the dev branch directly.
 * `pg` is loaded dynamically so type-level imports do not force the CommonJS
 * module into the Workers test runtime.
 */
export async function createClient(env: DbEnv): Promise<PgClient> {
  const connectionString = env.HYPERDRIVE?.connectionString ?? env.DEV_NEON_URL;
  if (!connectionString) {
    throw new Error(
      "No database connection available. Set HYPERDRIVE (production) or DEV_NEON_URL (local).",
    );
  }
  const { Client } = await import("pg");
  return new Client({ connectionString });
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
