import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout } from "node:timers/promises";

const supplied = process.env.OR_LOCAL_INTEGRATION_ENV === "provided";
const status = supplied ? null : JSON.parse(execFileSync(
  "supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
));
const apiUrl = status?.API_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishable = status?.PUBLISHABLE_KEY ?? status?.ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const service = status?.SECRET_KEY ?? status?.SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
const database = status?.DB_URL ?? process.env.OR_TEST_DB_URL;
const local = /^127\.0\.0\.1$|^localhost$/;
if (!apiUrl || !database || !publishable || !service || !local.test(new URL(apiUrl).hostname) ||
    !local.test(new URL(database).hostname)) {
  throw new Error("Integration tests require a disposable local Supabase stack.");
}

const port = process.env.OR_TEST_APP_PORT ?? "3300";
const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: apiUrl,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishable,
  SUPABASE_SECRET_KEY: service,
  OR_TEST_DB_URL: database,
  OR_TEST_APP_URL: `http://127.0.0.1:${port}`,
  CRON_SECRET: randomBytes(32).toString("hex"),
};
const app = spawn("next", ["start", "--hostname", "127.0.0.1", "--port", port], { env, stdio: "inherit" });
try {
  let listening = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (app.exitCode !== null) break;
    try {
      listening = (await fetch(`${env.OR_TEST_APP_URL}/api/v1/health`)).ok;
      if (listening) break;
    } catch {
      await setTimeout(250);
    }
  }
  if (!listening) throw new Error("The local API did not become ready.");
  const args = ["--test", "tests/integration/backend.mjs", "tests/integration/owner-exports.mjs"];
  const tests = spawn(process.execPath, args, { env, stdio: "inherit" });
  process.exitCode = await new Promise((resolve, reject) => {
    tests.on("error", reject);
    tests.on("exit", (code) => resolve(code ?? 1));
  });
} finally {
  app.kill("SIGTERM");
}
