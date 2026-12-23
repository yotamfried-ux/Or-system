// Run only after loading a tracked previous schema and a completed, idle
// synthetic dataset. Never call the live proxy or alter production history.
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { isolatedDatabase } from "./guard.mjs";

const db=new URL(isolatedDatabase());
const env={...process.env,PGHOST:db.hostname,PGPORT:db.port,PGDATABASE:"or_verify",
  PGUSER:decodeURIComponent(db.username),PGPASSWORD:decodeURIComponent(db.password)};
delete env.PGHOSTADDR;
delete env.PGSERVICE;
function sql(input) {
  const result=spawnSync("psql",["-XqtA","-v","ON_ERROR_STOP=1"],{input,env,encoding:"utf8"});
  if(result.status!==0) throw Error("Upgrade check failed: "+result.stderr.split("\n").filter(s=>s.includes("ERROR:")).map(s=>s.slice(0,150)).join("\n"));
  return result.stdout.trim();
}
assert.equal(sql(`select current_database()='or_verify' and host(inet_server_addr())='127.0.0.1'
  and current_setting('server_version_num')::int/10000=15 and exists
  (select from scale_test.run where completed=trainees and completed>=500);`),"t");
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
const files=readdirSync("supabase/migrations").filter(s=>s.endsWith(".sql")).sort();
const ledger=()=>sql('select filename from or_private.schema_migrations order by filename collate "C";').split("\n");
const prior=ledger();
assert(prior.length && prior.length<files.length);
assert.deepEqual(prior,files.slice(0,prior.length));
const snapshot=()=>Object.fromEntries(sql(readFileSync("tests/load/integrity-manifest.sql","utf8")).split("\n")
  .map(row=>{ const [table,...values]=row.split("|"); return [table,values]; }));
// The legacy release ledger has only filename and applied_at. The real
// migration plan adds source_sha256, so do not pre-alter the test database
// or manufacture historical digests before taking the baseline.
const priorDigests=sql(`select filename,to_jsonb(m)->>'source_sha256'
  from or_private.schema_migrations m order by filename collate "C";`).split("\n");
const before=snapshot();
// The starter library adds exercises for the owner. Every earlier exercise must stay identical, and the additions
// must be exactly that library: remember which exercises existed, and sign those alone after the upgrade.
const starter="20261223190000_starter_exercises.sql";
const addsStarter=files.includes(starter)&&!prior.includes(starter);
const earlier=sql("select coalesce(array_agg(id),'{}') from public.exercises;");
const owners=Number(sql(`select count(*) from or_private.owner_grants g join public.profiles p on p.id=g.profile_id
  where g.revoked_at is null and p.role='coach';`));
const plan=execFileSync("bash",["scripts/db/migration-plan.sh"],{encoding:"utf8"});
const start=performance.now();
const result=sql(plan);
const durationMs=performance.now()-start;
assert.equal(result.split("\n").filter(line=>line.startsWith("Applying ")).length,files.length-prior.length);
assert.deepEqual(ledger(),files);
const currentDigests=sql('select filename,source_sha256 from or_private.schema_migrations order by filename collate "C";').split("\n");
assert.deepEqual(currentDigests.slice(0,prior.length),priorDigests,"must retain earlier migration digests");
for(const entry of currentDigests.slice(prior.length)) assert.match(entry,/\|[a-f0-9]{64}$/);
const after=snapshot();
const untouched={...after};
if(addsStarter) {
  untouched["public.exercises"]=sql(`with kept as (
      select (case when to_jsonb(t)->'alternatives_na'='false'::jsonb then to_jsonb(t)-'alternatives_na' else to_jsonb(t) end)::text as j
      from public.exercises t where id=any('${earlier}'::uuid[]))
    select count(*),coalesce(bit_xor(hashtextextended(j,7)),0),coalesce(sum(hashtextextended(j,137)),0) from kept;`).split("|");
  const [added,expected]=sql(`select count(*),count(*) filter(where e.notes like 'מאגר פתיחה%' and exists(
      select from or_private.owner_grants g where g.profile_id=e.coach_id and g.revoked_at is null))
    from public.exercises e where not e.id=any('${earlier}'::uuid[]);`).split("|").map(Number);
  assert.equal(added,121*owners,"adds the starter library once per owner");
  assert.equal(expected,added,"adds nothing but the starter library");
}
for(const [table,signature] of Object.entries(before)) {
  if(table!=="or_private.schema_migrations") assert.deepEqual(untouched[table],signature,table);
}
assert.equal(sql(plan),"","second execution must apply no files");
assert.deepEqual(snapshot(),after);
const invalid=sql(`select count(*) from pg_index where not indisvalid or not indisready;`);
assert.equal(invalid,"0");
console.log(JSON.stringify({
  sha:git("rev-parse","HEAD"),dirty:!!git("status","--porcelain"),prior:prior.at(-1),durationMs,
  applied:files.slice(prior.length),replayApplied:0,invalidIndexes:Number(invalid),before,after,
},null,2));
