import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const env = { PATH: process.env.PATH, GCP_PROJECT: "p", GCP_REGION: "r", CLOUDSQL_INSTANCE: "p:r:i", LIVE_SERVICE: "or-system",
  DEMO_URL: "https://demo.example", LIVE_URL: "https://live.example" };
const script = readFileSync("scripts/ops/demo-site.sh", "utf8");

test("the demo script refuses to touch the live service", () => {
  const result = spawnSync("bash", ["scripts/ops/demo-site.sh", "reset"], { encoding: "utf8", env: { ...env, DEMO_SERVICE: "or-system" } });
  assert.equal(result.status, 2);
});
test("the demo login is kept out of the live database and only the demo database is dropped", () => {
  assert.match(script, /^db=or_demo_db /m);
  assert.match(script, /revoke connect on database or_system_db from public;/);
  assert.deepEqual([...script.matchAll(/drop database[^;]*/g)].map(([s]) => s), ["drop database if exists $db with (force)"]);
});
test("the clean-up needs a recent backup and runs only on the demo database", () => {
  const clean = script.slice(script.indexOf("\nclean)"), script.indexOf("*) echo"));
  assert.ok(clean.indexOf("Nothing was removed.") > 0 && clean.indexOf("Nothing was removed.") < clean.indexOf("demo-clean.sql"));
  assert.match(clean, /\$\(at "\$db"\)/);
  assert.match(readFileSync("scripts/ops/demo-clean.sql", "utf8"), /not in \('or_demo_db','or_verify'\)/);
});
test("invented people never get mail that bounces", () => {
  const data = readFileSync("scripts/ops/demo-data.sql", "utf8");
  assert.match(data, /current_database\(\) <> 'or_verify'/);
  assert.match(data, /@resend\.dev/);
});
test("two copies of the demo fit in the connections of its login, and the update sets them", () => {
  const pool = Number(script.match(/\["PG_POOL_MAX","(\d+)"\]/)[1]), logins = Number(script.match(/^logins=(\d+)$/m)[1]);
  assert.ok(logins >= 2 * pool, `${logins} connections for two copies with ${pool} each`);
  assert.match(script.slice(script.indexOf("\nupdate)"), script.indexOf("\nclean)")), /alter role \$login connection limit \$logins/);
});
