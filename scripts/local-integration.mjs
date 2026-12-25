import {isolatedDatabase} from "./verify/guard.mjs";
import { spawn } from "node:child_process";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import { randomBytes } from "node:crypto";
import { startEosReceiver } from "../tests/fixtures/eos-receiver-server.mjs";
import { setTimeout } from "node:timers/promises";

const database = process.env.CLOUD_SQL_DATABASE_URL ?? process.env.OR_TEST_DB_URL;
const local = /^127\.0\.0\.1$|^localhost$/;
if (!database || !local.test(new URL(database).hostname)) {
  throw new Error("Integration tests require a disposable local PostgreSQL database (CLOUD_SQL_DATABASE_URL or OR_TEST_DB_URL).");
}

const testDb=isolatedDatabase();
if(new URL(testDb).host!==new URL(database).host || new URL(database).pathname!=="/or_verify")
  throw new Error("Expected both connections on the same disposable cluster");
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
// Test client and Next must see the same isolated object store. No real
// bucket, cloud metadata endpoint or external receiver is contacted.
const store=mkdtempSync("/tmp/or-store-");
writeFileSync(store+"/key",randomBytes(32),{mode:0o600,flag:"wx"});
const preload=["--import","./tests/integration/storage-double.mjs"];
const env = {
  ...process.env,
  TEST_STORE:store,
  GCS_PROGRESS_BUCKET:"synthetic-progress",
  GCS_TECHNIQUE_BUCKET:"synthetic-technique",
  GCS_MEDICAL_BUCKET:"synthetic-medical",
  GCS_SITE_BUCKET:"synthetic-site",
  GCS_PROFESSIONAL_BUCKET:"synthetic-professional",
  OR_TEST_DB_URL: process.env.OR_REVIEW_DB_URL,
  APP_ORIGIN: `http://127.0.0.1:${port}`,
  OR_TEST_APP_URL: `http://127.0.0.1:${port}`,
  CRON_SECRET: randomBytes(32).toString("hex"),
  EOS_RECEIVER_URL: `http://127.0.0.1:${eosPort}/v1/aggregate-reports`,
  EOS_INSTALLATION_CODE: "or-fixture",
  EOS_INSTALLATION_KEY: eosKey,
  OR_EOS_ALLOW_LOOPBACK: "1",
  OR_TEST_EOS_ADMIN: `http://127.0.0.1:${eosPort}/__received`,
  OR_TEST_EOS_WINDOW: monthStart(-1),
};
const runtime={...env};
delete runtime.OR_TEST_DB_URL;
delete runtime.OR_REVIEW_DB_URL;
delete runtime.PGPASSWORD;
const app = spawn(process.execPath, [...preload,"./node_modules/next/dist/bin/next","start", "--hostname", "127.0.0.1", "--port", port], { env:runtime, stdio: "inherit" });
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
  const args = [...preload,"--test","--test-concurrency=1", "tests/integration/backend.mjs", "tests/integration/storage-failures.mjs", "tests/integration/owner-exports.mjs", "tests/integration/eos-export.mjs", "tests/integration/resend-webhook.mjs", "tests/integration/durability-oracle.mjs", "tests/security/isolation-suite.mjs", "tests/security/http-authz.mjs"];
  const tests = spawn(process.execPath, args, { env, stdio: "inherit" });
  process.exitCode = await new Promise((resolve, reject) => {
    tests.on("error", reject);
    tests.on("exit", (code) => resolve(code ?? 1));
  });
} finally {
  app.kill("SIGTERM");
  eos.server.close();
  rmSync(store,{recursive:true,force:true});
}
