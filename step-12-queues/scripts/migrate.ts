import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { neon } from "@neondatabase/serverless";

// Migrations MUST run as stockroom_owner, never as the connector role.
const url = process.env.DEV_NEON_MIGRATIONS_URL ?? process.env.NEON_URL;
if (!url) {
  throw new Error(
    "DEV_NEON_MIGRATIONS_URL is not set. Put the step-12-dev connection string using stockroom_owner in .dev.vars (gitignored) and run: npm run db:migrate",
  );
}

const sql = neon(url);
const directory = join(process.cwd(), "db", "migrations");

await sql.query(`CREATE TABLE IF NOT EXISTS mcp_migrations (
  name text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
)`);

/** Strip line comments and split into individual statements. */
function statements(file: string): string[] {
  return readFileSync(join(directory, file), "utf8")
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n")
    .split(";")
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
}

const files = readdirSync(directory).filter((file) => file.endsWith(".sql")).sort();

for (const file of files) {
  const applied = await sql`SELECT 1 FROM mcp_migrations WHERE name = ${file}`;
  if (applied.length > 0) {
    console.log(`already applied: ${file}`);
    continue;
  }

  // Apply one statement at a time: Neon's HTTP driver executes a single
  // statement per request, and each succeeds or fails on its own.
  for (const statement of statements(file)) {
    await sql.query(statement);
  }
  await sql`INSERT INTO mcp_migrations (name) VALUES (${file})`;
  console.log(`applied: ${file}`);
}

