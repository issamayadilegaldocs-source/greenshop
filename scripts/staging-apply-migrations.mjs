#!/usr/bin/env node
/**
 * Applies missing SQL migrations from supabase/migrations/*.sql to a staging Postgres DB.
 * Reads STAGING_DB_URL from environment and strictly REFUSES the production Supabase ref.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const PROD_REF = "msjlwxjsmijwnyywhknf";
const dbUrl = (process.env.STAGING_DB_URL || "").trim();

if (!dbUrl) {
  console.error("ERROR: STAGING_DB_URL environment variable is required.");
  process.exit(1);
}
if (dbUrl.toLowerCase().includes(PROD_REF)) {
  console.error(`REFUSED: STAGING_DB_URL points to production project (${PROD_REF}). Aborting.`);
  process.exit(2);
}

const migrationsDir = path.resolve(process.cwd(), "supabase/migrations");
const files = fs
  .readdirSync(migrationsDir)
  .filter((f) => /^\d{4}_.*\.sql$/.test(f))
  .sort();

// Ensure tracking table exists in staging
execFileSync(
  "psql",
  [
    dbUrl,
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    "create schema if not exists supabase_migrations; create table if not exists supabase_migrations.schema_migrations (version text primary key);",
  ],
  { stdio: "inherit" },
);

const appliedRaw = execFileSync(
  "psql",
  [dbUrl, "-t", "-A", "-c", "select version from supabase_migrations.schema_migrations;"],
  { encoding: "utf8" },
);
const applied = new Set(
  appliedRaw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean),
);

let count = 0;
for (const file of files) {
  const version = file.slice(0, 4);
  if (applied.has(version)) continue;
  console.log(`Applying ${file}...`);
  execFileSync(
    "psql",
    [dbUrl, "-v", "ON_ERROR_STOP=1", "--single-transaction", "-f", path.join(migrationsDir, file)],
    { stdio: "inherit" },
  );
  execFileSync(
    "psql",
    [
      dbUrl,
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      `insert into supabase_migrations.schema_migrations(version) values ('${version}') on conflict do nothing;`,
    ],
    { stdio: "inherit" },
  );
  count += 1;
}

console.log(`Done. Applied ${count} new migration(s) to staging.`);
