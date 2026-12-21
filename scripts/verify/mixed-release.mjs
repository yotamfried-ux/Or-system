// Two real builds on one temporary PostgreSQL cluster. Keep received bodies,
// session cookies and server logs out of the public workflow.
import assert from "node:assert/strict";
import {spawn,execFileSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import {setTimeout as delay} from "node:timers/promises";
import {Client} from "pg";
import {db,synthetic} from "./fixture.mjs";
import {isolatedDatabase} from "./guard.mjs";

const {GITHUB_SHA,BASELINE}=process.env;
assert.equal(process.env.GITHUB_ACTIONS,"true");
assert.equal(BASELINE,"1e5087a480997b765f11d1e9098e942bbd0434e6");
assert.match(GITHUB_SHA,/^[a-f0-9]{40}$/);
assert.notEqual(GITHUB_SHA,BASELINE);
const runtime=new URL(isolatedDatabase(process.env.CLOUD_SQL_DATABASE_URL));
assert.equal(runtime.username,"or_runtime");
assert.equal(runtime.port,new URL(db).port);
const fixture=new Client({connectionString:db});
const running=new Set();
const get=(base,path,token,method="GET")=>fetch(base+path,{
  method,headers:{origin:base,...(token?{cookie:"or_session="+token}:{})},
  redirect:"manual",signal:AbortSignal.timeout(8000)
});
async function start(cwd,sha,port,unavailable=false) {
  const url=new URL(runtime);
  if(unavailable) url.port="1"; // closed loopback port, never a managed service
  const base="http://127.0.0.1:"+port;
  const env={PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:"production",
    NEXT_TELEMETRY_DISABLED:"1",NEXT_PUBLIC_APP_URL:base,RELEASE_SHA:sha,
    REVIEW_DEPLOYMENT:"on",CLOUD_SQL_DATABASE_URL:url.href};
  for(const name of ["SESSION_SECRET","CRON_SECRET","LEAD_HASH_SECRET","REVIEW_DEMO_PASSWORD"]) env[name]=process.env[name];
  const child=spawn("./node_modules/.bin/next",["start","-H","127.0.0.1","-p",String(port)],{cwd,env,stdio:"ignore"});
  running.add(child);
  for(let n=0;n<100;n++) {
    if(child.exitCode!==null) throw Error("server exit");
    const live=await get(base,"/api/v1/health").catch(()=>null);
    if(live?.ok) {
      assert.equal((await live.json()).releaseSha,sha);
      const ready=await get(base,"/api/v1/health?ready=1");
      assert.equal(ready.status,unavailable?503:200);
      if(!unavailable) assert.equal((await ready.json()).database,"ok");
      return {base,child};
    }
    await delay(200);
  }
  throw Error("server timeout");
}
async function stop(child) {
  if(child.exitCode===null && !child.signalCode) {
    const done=new Promise(resolve=>child.once("exit",resolve));
    const timeout=setTimeout(()=>child.kill("SIGKILL"),5000);
    child.kill("SIGTERM");
    await done;
    clearTimeout(timeout);
  }
  running.delete(child);
}
function stage(name){console.log("Compatibility phase "+name);}
const account=coach=>synthetic(randomUUID()+"@e2e.or.test",randomUUID(),coach,coach);
const roster="/api/v1/owner/customers";
async function changedSession(writer,reader,actor) {
  assert.equal((await get(reader,roster,actor.token)).status,403);
  assert.equal((await get(writer,"/auth/signout",actor.token,"POST")).status,303);
  assert.equal((await get(reader,roster,actor.token)).status,401);
}
try {
  await fixture.connect();
  const ledger=async()=>Number((await fixture.query("select count(*) n from or_private.schema_migrations")).rows[0].n);
  assert.equal(await ledger(),40);
  const owner=await account(true),trainee=await account(false),rel=randomUUID();
  await fixture.query("insert into or_private.owner_grants(profile_id) values ($1)",[owner.id]);
  await fixture.query("insert into public.coach_trainees(id,coach_id,trainee_id,active) values($1,$2,$3,true)",[rel,owner.id,trainee.id]);
  async function verify(base) {
    const list=await get(base,roster,owner.token);
    assert.equal(list.status,200);
    const data=await list.json();
    assert.equal(data.total,1);
    assert.deepEqual(data.rows.map(r=>r.relationship_id),[rel]);
    const count=await get(base,roster+"?mode=count",owner.token);
    assert.equal(count.status,200);
    assert.equal((await count.json()).total,1);
    assert.equal((await get(base,roster,trainee.token)).status,403);
    assert.equal((await get(base,roster)).status,401);
  }
  stage("previous release on historical schema");
  const old=await start("../baseline",BASELINE,3101);
  await verify(old.base);
  stage("upgrade while previous server stays online");
  const plan=execFileSync("bash",["scripts/db/migration-plan.sh"]);
  const migrate=()=>execFileSync("psql",["-XqAt","-v","ON_ERROR_STOP=1",db],{input:plan,stdio:["pipe","pipe","pipe"],encoding:"utf8"});
  const delta=migrate().split("\n").filter(s=>s.startsWith("Applying ")).length;
  assert.ok(delta>0);
  assert.equal(await ledger(),40+delta);
  await verify(old.base);
  stage("refuse candidate without database readiness");
  const failed=await start(".",GITHUB_SHA,3102,true);
  await verify(old.base);
  await stop(failed.child);
  stage("concurrent authorized and denied reads");
  const current=await start(".",GITHUB_SHA,3102);
  await Promise.all([verify(old.base),verify(current.base)]);
  stage("cross-version session invalidation in both directions");
  await changedSession(old.base,current.base,await account(false));
  await changedSession(current.base,old.base,await account(false));
  stage("candidate removed and previous release restarted");
  await stop(current.child);
  await stop(old.child);
  const restored=await start("../baseline",BASELINE,3101);
  await verify(restored.base);
  assert.equal(migrate().trim(),"");
  assert.equal(await ledger(),40+delta);
  assert.equal((await fixture.query("select count(*)::int n from public.coach_trainees where id=$1 and coach_id=$2 and trainee_id=$3 and active",[rel,owner.id,trainee.id])).rows[0].n,1);
  console.log("Compatibility passed with "+delta+" new migrations, zero replay and matching relationship");
} catch(error) {
  const line=error.stack?.match(/mixed-release\.mjs:(\d+):/)?.[1];
  console.error("Compatibility failed at line "+(line??"unknown")+" code "+(/^[A-Z0-9_]{1,30}$/.test(error.code)?error.code:"unknown"));
  if(Number.isInteger(error.actual)&&Number.isInteger(error.expected)) console.error("Numeric mismatch "+error.actual+" expected "+error.expected);
  process.exitCode=1;
} finally {
  await Promise.all([...running].map(stop));
  await fixture.end();
}
