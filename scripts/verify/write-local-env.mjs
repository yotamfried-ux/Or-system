import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

/** Generate .env.local for the local ephemeral Postgres verification database without logging secret values. */
function main() {
  const lines = [
    "CLOUD_SQL_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/postgres",
    "NEXT_PUBLIC_APP_URL=http://127.0.0.1:3100",
    "REVIEW_BASE_URL=http://127.0.0.1:3100",
    `LEAD_HASH_SECRET=${randomBytes(32).toString("hex")}`,
    `CRON_SECRET=${randomBytes(32).toString("hex")}`,
    `REVIEW_DEMO_PASSWORD=Verify-${randomBytes(12).toString("hex")}!`,
    "NEXT_TELEMETRY_DISABLED=1",
  ];

  writeFileSync(".env.local", lines.join("\n") + "\n", { mode: 0o600 });
  console.log("Wrote .env.local for local Postgres verification database (127.0.0.1).");
}

main();
