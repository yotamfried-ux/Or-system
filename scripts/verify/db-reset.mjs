import {execFileSync} from "node:child_process";
import {readdirSync} from "node:fs";
import {isolatedDatabase} from "./guard.mjs";
const db=isolatedDatabase();
const sql=(...args)=>execFileSync("psql",["-X","-v","ON_ERROR_STOP=1",db,...args],{encoding:"utf8"});
if(sql("-Atc","select count(*) from pg_namespace where nspname in ('auth','storage','or_private')").trim()!=="0") throw Error("Database already initialized. Create a fresh ephemeral cluster.");
// Match the release runner's one-transaction-per-file boundary. In
// particular SET LOCAL lock and statement timeouts need a transaction.
const applyFile=path=>sql("--single-transaction","-f",path);
applyFile("db/bootstrap.sql");
const dir="supabase/migrations/";
const files=readdirSync(dir).filter(n=>n.endsWith(".sql")).sort();
// Historical RLS definitions require the auth functions and assurance column before their creation.
applyFile(dir+"20261211100000_auth_shim.sql");
for(const file of files) {
  console.log("Applying",file);
  applyFile(dir+file);
  if(file.endsWith("_auth_users_sessions.sql")) sql("-c","alter table auth.sessions add column aal text not null default 'aal1'");
}
sql("-c","create role or_runtime login noinherit nosuperuser nobypassrls; grant authenticated, anon, service_role, or_identity to or_runtime");
