import { neon } from "@neondatabase/serverless";

/** A tagged-template SQL function. Tests inject a fake with this shape. */
export type Sql = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Promise<Record<string, unknown>[]>;

export interface NeonEnv {
  NEON_URL?: string;
}

/**
 * Connect to Neon with its serverless driver. This step does not use
 * Hyperdrive (that arrives in step 6) and does not use an ORM. The connection
 * string comes only from the environment; it is never hardcoded.
 */
export function createSql(env: NeonEnv): Sql {
  if (typeof env.NEON_URL !== "string" || env.NEON_URL.length === 0) {
    throw new Error(
      "NEON_URL is not set. Put the Neon pooled connection string in .dev.vars (local) or set it with `wrangler secret put NEON_URL` (deployed).",
    );
  }
  return neon(env.NEON_URL) as Sql;
}
