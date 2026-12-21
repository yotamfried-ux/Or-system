// node --conditions=react-server --test tests/integration/pool-failures.mjs
// Only this test's own synthetic runtime backends can be interrupted.
import {test} from "node:test";
import {randomUUID} from "node:crypto";
import {fork} from "node:child_process";
import {once} from "node:events";
import {setTimeout as wait} from "node:timers/promises";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
import {Client} from "pg";
import {isolatedDatabase} from "../../scripts/verify/guard.mjs";
import {synthetic} from "../../scripts/verify/fixture.mjs";
const setup=new URL(isolatedDatabase());
const runtime=new URL(isolatedDatabase(process.env.CLOUD_SQL_DATABASE_URL));
assert.equal(runtime.port,setup.port);
assert.equal(runtime.username,"or_runtime");
process.env.PG_POOL_MAX="2";
const {pool,withRequestContext}=await import("../../src/lib/cloudsql-client.ts");
const write=(c,name)=>c.query("select public.set_display_name_v1($1)",[name]);
if(process.argv[2]==="pending") {
  const [ctx]=await once(process,"message");
  await withRequestContext(ctx,async c=>{
    await write(c,"uncommitted");
    process.send("written");
    await wait(30000);
    throw Error("child not interrupted");
  });
} else test("runtime pool survives idle disconnect, transaction loss, deadlock, timeout and process loss", {timeout:60000},async t=>{
  const db=new Client({connectionString:setup.href});
  await db.connect();
  t.after(async()=>{await db.end();await pool.end();});
  const {id}=await synthetic(randomUUID()+"@example.com",randomUUID());
  const {rows:[session]}=await db.query("select id from auth.sessions where user_id=$1",[id]);
  const ctx={uid:id,role:"authenticated",claims:{sub:id,session_id:session.id,role:"authenticated",aal:"aal1"}};
  const read=async()=>(await db.query("select display_name from public.profiles where id=$1",[id])).rows[0].display_name;
  const terminate=async pid=>{
    const {rows}=await db.query("select pg_terminate_backend(pid) as ok from pg_stat_activity where datname=current_database() and usename='or_runtime' and pid=$1",[pid]);
    assert.equal(rows[0]?.ok,true);
  };
  const baseline=await withRequestContext(ctx,async c=>{
    await write(c,"confirmed");
    return (await c.query("select pg_backend_pid() pid")).rows[0].pid;
  });
  assert.equal(await read(),"confirmed");
  await terminate(baseline);
  for(let n=0;pool.totalCount&&n<100;n++) await wait(20);
  assert.equal(pool.totalCount,0);
  await assert.rejects(withRequestContext(ctx,async c=>{
    await write(c,"interrupted");
    const pid=(await c.query("select pg_backend_pid() pid")).rows[0].pid;
    await Promise.all([c.query("select pg_sleep(3)"),wait(100).then(()=>terminate(pid))]);
  }),e=>e.code==="57P01"||/terminated/.test(e.message));
  assert.equal(await read(),"confirmed");
  await assert.rejects(withRequestContext(ctx,async c=>{
    await write(c,"late");
    await c.query("set local statement_timeout='80ms'");
    await c.query("select pg_sleep(1)");
  }),{code:"57014"});
  assert.equal(await read(),"confirmed");
  const child=fork(fileURLToPath(import.meta.url),["pending"],{execArgv:["--conditions=react-server"],stdio:["ignore","ignore","inherit","ipc"]});
  try {
    const ready=once(child,"message",{signal:AbortSignal.timeout(12000)});
    child.send(ctx);
    assert.equal((await ready)[0],"written");
    const ended=once(child,"exit");
    child.kill("SIGKILL");
    await ended;
  } finally {if(!child.killed) child.kill("SIGKILL");}
  assert.equal(await read(),"confirmed");
  let count=0,release;
  const barrier=new Promise(resolve=>{release=resolve;});
  const key=randomUUID();
  const race=await Promise.allSettled([0,1].map(i=>withRequestContext(ctx,async c=>{
    const lock=j=>c.query("select pg_advisory_xact_lock(hashtextextended($1,0))",[key+j]);
    await c.query("set local statement_timeout='6s'");
    await lock(i);
    if(++count===2) release();
    await barrier;
    await lock(1-i);
    await write(c,"winner"+i);
  })));
  const winner=race.findIndex(x=>x.status==="fulfilled");
  assert.ok(winner>=0);
  assert.equal(race[1-winner].reason?.code,"40P01");
  assert.equal(await read(),"winner"+winner);
  await withRequestContext(ctx,c=>write(c,"recovered"));
  assert.equal(await read(),"recovered");
  assert.equal(pool.waitingCount,0);
});
