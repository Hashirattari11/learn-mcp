import { Pool } from "@neondatabase/serverless";
import type { DbEnv } from "./pg-client";

type D1Result<T = Record<string, unknown>> = { results: T[]; success: boolean; meta?: any };
export type BoundStmt = {
  first: <T = Record<string, unknown>>() => Promise<T | null>;
  all: <T = Record<string, unknown>>() => Promise<D1Result<T>>;
  run: () => Promise<D1Result>;
  raw: <T = unknown[]>() => Promise<T[]>;
  __exec: () => Promise<D1Result>;
};
export type Prepared = { bind: (...args: unknown[]) => BoundStmt; first: <T = Record<string, unknown>>() => Promise<T | null>; all: <T = Record<string, unknown>>() => Promise<D1Result<T>>; run: () => Promise<D1Result> };
export type AuthDb = { prepare: (sql: string) => Prepared; batch: (stmts: BoundStmt[]) => Promise<D1Result[]>; __pool: Pool };

function toPg(sql: string): string {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

function getConn(env: DbEnv): string {
  const hyper = env.HYPERDRIVE?.connectionString;
  const useHyperdrive = typeof hyper === "string" && !hyper.includes("placeholder");
  const cs = useHyperdrive ? hyper : env.DEV_NEON_URL;
  if (!cs) throw new Error("No database connection available for auth DB.");
  return cs;
}

function getPool(env: DbEnv): Pool {
  const cs = getConn(env);
  return new Pool({ connectionString: cs, max: 1 });
}

export function createAuthDb(env: DbEnv): AuthDb {
  // Tests inject a fake auth DB so route-guard logic runs without a network.
  const testDb = (env as { __testAuthDb?: AuthDb }).__testAuthDb;
  if (testDb) return testDb;
  const pool = getPool(env);
  const prepare = (sql: string): Prepared => {
    const pgSql = toPg(sql);
    const make = (args: unknown[]): BoundStmt => ({
      first: async <T = Record<string, unknown>>() => {
        const r = await pool.query(pgSql, args);
        return (r.rows[0] as T) ?? null;
      },
      all: async <T = Record<string, unknown>>() => {
        const r = await pool.query(pgSql, args);
        return { results: r.rows as T[], success: true, meta: { changes: r.rowCount ?? 0 } };
      },
      run: async () => {
        const r = await pool.query(pgSql, args);
        return { results: [], success: true, meta: { changes: r.rowCount ?? 0 } };
      },
      raw: async <T = unknown[]>() => {
        const r = await pool.query(pgSql, args);
        return r.rows as T[];
      },
      __exec: async () => {
        const r = await pool.query(pgSql, args);
        return { results: r.rows as any[], success: true, meta: { changes: r.rowCount ?? 0 } };
      },
    });
    return {
      bind: (...args: unknown[]) => make(args),
      first: async <T = Record<string, unknown>>() => make([]).first<T>(),
      all: async <T = Record<string, unknown>>() => make([]).all<T>(),
      run: async () => make([]).run(),
    };
  };
  const batch = async (stmts: BoundStmt[]): Promise<D1Result[]> => {
    // sequential to preserve order; simple
    const out: D1Result[] = [];
    for (const s of stmts) out.push(await (s as any).__exec());
    return out;
  };
  return { prepare, batch, __pool: pool };
}

export function getAuthPool(env: DbEnv): Pool {
  return getPool(env);
}

export function getDbConnectionString(env: DbEnv): string {
  return getConn(env);
}
