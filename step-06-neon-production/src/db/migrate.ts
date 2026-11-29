import { getMigrations } from "better-auth/db/migration";
import { createAuth, type AuthEnv } from "../auth";

/**
 * Apply Better Auth's schema to the D1 database. This is used by local tests
 * and by a one-time production setup (run from your own machine, not by the
 * MCP server at request time).
 */
export async function migrateAuthDatabase(env: AuthEnv): Promise<{
  created: string[];
  added: string[];
  sql: string;
}> {
  const auth = createAuth(env);
  const migration = await getMigrations(auth.options);
  const sql = await migration.compileMigrations();
  await migration.runMigrations();
  return {
    created: migration.toBeCreated.map((table) => table.table),
    added: migration.toBeAdded.map((table) => table.table),
    sql,
  };
}
