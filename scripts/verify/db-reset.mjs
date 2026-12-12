#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Reset the local ephemeral Postgres verification database and re-apply all
 * SQL migrations in supabase/migrations/*.sql in sorted order.
 */
function main() {
  const dbUrl = process.env.CLOUD_SQL_DATABASE_URL || process.env.DATABASE_URL;
  if (!dbUrl || !dbUrl.trim()) {
    throw new Error("Missing CLOUD_SQL_DATABASE_URL or DATABASE_URL.");
  }

  let parsed;
  try {
    parsed = new URL(dbUrl);
  } catch {
    throw new Error("Refusing to reset: invalid database URL.");
  }

  if (parsed.hostname !== "127.0.0.1" && parsed.hostname !== "localhost") {
    throw new Error(`Refusing to reset non-loopback database host: ${parsed.hostname || "(empty)"}`);
  }

  execFileSync(
    "psql",
    [
      "-X",
      "-v",
      "ON_ERROR_STOP=1",
      dbUrl,
      "-c",
      "drop schema if exists or_private, auth, public cascade; create schema public;",
    ],
    { stdio: "inherit" },
  );

  const migrationsDir = join(process.cwd(), "supabase", "migrations");
  const migrationFiles = readdirSync(migrationsDir)
    .filter((name) => name.endsWith(".sql"))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  if (migrationFiles.length === 0) {
    throw new Error("No migration files found in supabase/migrations.");
  }

  for (const file of migrationFiles) {
    const filePath = join(migrationsDir, file);
    console.log(`Applying migration: supabase/migrations/${file}`);
    execFileSync(
      "psql",
      ["-X", "-v", "ON_ERROR_STOP=1", dbUrl, "-f", filePath],
      { stdio: "inherit" },
    );
  }
}

main();
