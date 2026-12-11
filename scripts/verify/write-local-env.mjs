import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

/** Generate .env.local from the running local Supabase stack without logging secret values. */
function main() {
  const raw = execFileSync(
    "./node_modules/.bin/supabase",
    ["status", "-o", "json"],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  const status = JSON.parse(raw);
  const apiUrl = status.API_URL;
  const publishable = status.PUBLISHABLE_KEY ?? status.ANON_KEY;
  const secret = status.SECRET_KEY ?? status.SERVICE_ROLE_KEY;
  const dbUrl = status.DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

  const isLoopback = (u) => /^127\.0\.0\.1$|^localhost$/.test(new URL(u).hostname);
  if (!apiUrl || !publishable || !secret || !isLoopback(apiUrl) || !isLoopback(dbUrl)) {
    throw new Error("Refusing to write .env.local: Supabase status did not return loopback endpoints.");
  }

  const lines = [
    `NEXT_PUBLIC_SUPABASE_URL=${apiUrl}`,
    `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${publishable}`,
    "NEXT_PUBLIC_APP_URL=http://127.0.0.1:3100",
    "REVIEW_BASE_URL=http://127.0.0.1:3100",
    `SUPABASE_SECRET_KEY=${secret}`,
    `OR_REVIEW_DB_URL=${dbUrl}`,
    `LEAD_HASH_SECRET=${randomBytes(32).toString("hex")}`,
    `CRON_SECRET=${randomBytes(32).toString("hex")}`,
    `REVIEW_DEMO_PASSWORD=Verify-${randomBytes(12).toString("hex")}!`,
    "NEXT_TELEMETRY_DISABLED=1",
  ];
  writeFileSync(".env.local", lines.join("\n") + "\n", { mode: 0o600 });
  console.log("Wrote .env.local for local Supabase verification stack (127.0.0.1).");
}

main();
