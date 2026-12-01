import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { startEosReceiver } from "../tests/fixtures/eos-receiver-server.mjs";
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
// A07/B10: synthetic EOS receiver (verbatim reference implementation) on loopback only.
// Month boundaries in Asia/Jerusalem, matching the database's business dates.
const [jy, jm] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit" })
  .format(new Date()).split("-").map(Number);
const monthStart = (offset) => new Date(Date.UTC(jy, jm - 1 + offset, 1)).toISOString().slice(0, 10);
const eosKey = randomBytes(32).toString("hex");
const eosPort = Number(process.env.OR_TEST_EOS_PORT ?? "3310");
const eos = await startEosReceiver({ port: eosPort, installation: "or-fixture", keyHex: eosKey,
  windows: [`${monthStart(-1)}/${monthStart(0)}`], metrics: ["paid_conversion"] });
const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: apiUrl,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishable,
  SUPABASE_SECRET_KEY: service,
  OR_TEST_DB_URL: database,
  OR_TEST_APP_URL: `http://127.0.0.1:${port}`,
  CRON_SECRET: randomBytes(32).toString("hex"),
  EOS_RECEIVER_URL: `http://127.0.0.1:${eosPort}/v1/aggregate-reports`,
  EOS_INSTALLATION_CODE: "or-fixture",
  EOS_INSTALLATION_KEY: eosKey,
  OR_EOS_ALLOW_LOOPBACK: "1",
  OR_TEST_EOS_ADMIN: `http://127.0.0.1:${eosPort}/__received`,
  OR_TEST_EOS_WINDOW: monthStart(-1),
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
  const args = ["--test", "tests/integration/backend.mjs", "tests/integration/owner-exports.mjs", "tests/integration/eos-export.mjs"];
  const tests = spawn(process.execPath, args, { env, stdio: "inherit" });
  process.exitCode = await new Promise((resolve, reject) => {
    tests.on("error", reject);
    tests.on("exit", (code) => resolve(code ?? 1));
  });
} finally {
  app.kill("SIGTERM");
  eos.server.close();
}
