import { neon } from "@neondatabase/serverless";

const appUrl = process.env.DEV_NEON_URL;
const ownerUrl = process.env.DEV_NEON_MIGRATIONS_URL;

if (!appUrl || !ownerUrl) {
  throw new Error("DEV_NEON_URL or DEV_NEON_MIGRATIONS_URL is missing from .dev.vars");
}

for (const [label, url] of [["app/connector", appUrl], ["migrations/owner", ownerUrl]] as const) {
  const sql = neon(url);
  const result = await sql`SELECT current_database() AS database, current_user AS role`;
  const row = result[0] as { database: string; role: string };
  console.log(`${label}: connected, database=${row.database}, role=${row.role}`);
}
