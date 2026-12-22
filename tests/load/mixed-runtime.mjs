// PG15 component soak. Real runtime pool, authorization, RPCs and SQL readback.
// node --conditions=react-server tests/load/mixed-runtime.mjs
import {receiptJournal} from "./receipts.mjs";
import {observe} from "./resources.mjs";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {execFileSync} from "node:child_process";
import {setTimeout as wait} from "node:timers/promises";
import {Client} from "pg";
import {isolatedDatabase} from "../../scripts/verify/guard.mjs";

const setup = new URL(isolatedDatabase());
const runtime = new URL(isolatedDatabase(process.env.CLOUD_SQL_DATABASE_URL));
assert.equal(runtime.username,"or_runtime");
assert.equal(runtime.port,setup.port);
const {pool,withRequestContext} = await import("../../src/lib/cloudsql-client.ts");
const db=new Client({connectionString:setup.href});
const users=Number(process.env.SCALE_USERS??25);
const seconds=Number(process.env.SCALE_SECONDS??1800);
assert(Number.isInteger(users) && users>=2 && users<=1000 && seconds>0 && seconds<=86400);
const mode=process.env.SCALE_MODE??"mixed";
const mixes={
  mixed:["calendar","history","message","metrics","progress","inbox","access","media"],
  read:["calendar","history","progress","inbox","access","media"],
  write:["message","metrics","metrics","inbox"],
};
assert(Object.hasOwn(mixes,mode));
const mix=mixes[mode];
const timings={},errors={},messages=new Map(),weights=new Map();
const runId=randomUUID();
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
const sha=git("rev-parse","HEAD"), dirty=!!git("status","--porcelain");
let peakPool=0,peakWait=0;
await db.connect();
try {
  const {rows:[run]}=await db.query("select * from scale_test.run where trainees=completed");
  assert(run && run.trainees>=users);
  const {rows:actors}=await db.query(`select r.trainee_id as uid,r.id as rel from coach_trainees r
    join memberships m on m.relationship_id=r.id where r.coach_id=$1 and m.status='active'
    order by r.id limit $2`,[run.coach,users-1]);
  actors.unshift({uid:run.coach});
  assert.equal(actors.length,users);
  for(const a of actors) {
    const session=randomUUID();
    await db.query("insert into auth.sessions(id,user_id,not_after) values($1,$2,now()+interval '26 hours')",[session,a.uid]);
    a.ctx={uid:a.uid,role:"authenticated",claims:{sub:a.uid,session_id:session,role:"authenticated",aal:"aal1"}};
  }
  const initial=Number((await db.query("select count(*) from chat_messages")).rows[0].count);
  const journal=receiptJournal(process.env.SCALE_RECEIPTS,{sha,dirty,runId,initial,users,seconds,mode});
  const stop=await observe(db);
  const start=performance.now();
  // Optional aggregate-only window logs survive an interrupted executor.
  // They cannot replace the complete post-run identity/measurement readback.
  const offsets={};
  // Compare a disjoint batch of committed IDs each minute on an independent
  // connection. Keep only aggregate evidence in the log. A failed comparison
  // remains a failure even if a subsequent check happens to pass.
  const batch=[];
  const observer=new Client({connectionString:setup.href});
  await observer.connect();
  let comparison=Promise.resolve(),checked=0,checkFailed=false;
  function checkpoint() {
    if (!batch.length) return;
    const pending=batch.splice(0);
    comparison=comparison.then(async()=>{
      const {rows:[{matches}]}=await observer.query(`
        select count(*)::int matches from unnest($1::uuid[],$2::uuid[],$3::uuid[],$4::uuid[]) x(id,op,rel,uid)
        join chat_messages m on m.id=x.id and m.relationship_id=x.rel and m.sender_id=x.uid
          and m.client_message_id=x.op and m.body=$5`,[
          pending.map(r=>r.id),pending.map(r=>r.op),pending.map(r=>r.rel),pending.map(r=>r.uid),runId]);
      assert.equal(matches,pending.length);
      checked+=matches;
    }).catch(()=>{checkFailed=true;});
  }
  let previous=start;
  const heartbeat=process.env.SCALE_PROGRESS==="1"?setInterval(()=>{
    const now=performance.now(),stats={};
    let calls=0;
    for(const [action,all] of Object.entries(timings)){
      const sample=all.slice(offsets[action]??0).sort((a,b)=>a-b);
      offsets[action]=all.length;
      if(!sample.length) continue;
      calls+=sample.length;
      const p=x=>+sample[Math.ceil(x*sample.length)-1].toFixed(2);
      stats[action]={n:sample.length,p50:p(.5),p95:p(.95),p99:p(.99)};
    }
    console.error(JSON.stringify({sha,dirty,users,mode,seconds:(now-start)/1000,
      windowSeconds:(now-previous)/1000,calls,rps:calls*1000/(now-previous),stats,
      cumulativeErrors:errors,peakPool,peakWait,acknowledgedMessages:messages.size,checked,checkFailed,readback:"pending"}));
    checkpoint();
    previous=now;
  },60000):undefined;
  async function worker(a,i) {
    let n=i;
    while(performance.now()-start<seconds*1000) {
      const action=i===0?"customers":mix[n%mix.length];
      const t=performance.now();
      const op=randomUUID();
      const value=5000+(n%500);
      try {
        const receipt=await withRequestContext(a.ctx,async c=>{
          await c.query("set local statement_timeout='6s'");
          const query=(sql)=>c.query(sql,[a.rel]);
          let result;
          switch(action) {
            case "customers":
              result=await c.query("select owner_customers_v1('{}','name',$1,25) as page",[(n*25)%run.trainees]);
              assert.equal(result.rows[0].page.total,run.trainees);
              assert.equal(result.rows[0].page.rows.length,Math.min(25,run.trainees-(n*25)%run.trainees));
              break;
            case "access": result=await query("select service_access_v1($1) as access"); assert.equal(result.rows[0].access.entitled,true); break;
            case "message": result=await c.query("select (send_chat_message_v1($1,$2,$3)).id",[a.rel,op,runId]); break;
            case "metrics": result=await c.query("select measured_on::text,steps,updated_at::text as stamp from record_progress_metrics_v2($1,current_date,70,$2,null,'{}',null,true)",[a.rel,value]); break;
            case "calendar": result=await query("select id,state,scheduled_at from calendar_workouts where relationship_id=$1 order by scheduled_at desc,id limit 20"); break;
            case "history": result=await query("select id,state from workout_sessions where relationship_id=$1 order by started_at desc,id limit 10"); break;
            case "progress": result=await query("select measured_on,steps from progress_metrics where relationship_id=$1 order by measured_on desc limit 25"); break;
            case "inbox": result=await query("select id,created_at from chat_messages where relationship_id=$1 order by created_at desc,id limit 30"); break;
            case "media": result=await query("select id,photo_angle from private_media where relationship_id=$1 and state='ready' order by created_at desc,id limit 20"); break;
          }
          assert(result.rowCount>0);
          if(action==="metrics") {
            const metric=result.rows[0];
            assert.equal(metric.steps,value);
            journal?.pending(op,a.rel,metric.measured_on,value,metric.stamp);
          }
          return result.rows[0];
        });
        if(action==="message") {
          journal?.message(op,a.rel,a.uid,receipt.id);
          messages.set(op,a.rel);
          batch.push({op,rel:a.rel,uid:a.uid,id:receipt.id});
          if(batch.length>=2000) checkpoint();
        }
        if(action==="metrics") {
          journal?.metric(op,a.rel,receipt.measured_on,value,receipt.stamp);
          weights.set(a.rel+"/"+receipt.measured_on,value);
        }
      } catch(e) {
        const code=action+"/"+(e.code??"unknown");
        errors[code]=(errors[code]??0)+1;
        if(errors[code]===1) console.error(code,/timeout exceeded when trying to connect/i.test(e.message)?"pool acquisition timeout":"operation failed");
      }
      (timings[action]??=[]).push(performance.now()-t);
      peakPool=Math.max(peakPool,pool.totalCount);
      peakWait=Math.max(peakWait,pool.waitingCount);
      n++;
      await wait(Math.min(800+(n%7)*80,Math.max(0,seconds*1000-(performance.now()-start))));
    }
  }
  let resources, elapsed;
  try {
    await Promise.all(actors.map(worker));
  } finally {
    clearInterval(heartbeat);
    elapsed=(performance.now()-start)/1000;
    checkpoint();
    await comparison;
    await observer.end();
    resources=await stop();
  }
  const stats={};
  let count=0;
  for(const [action,samples] of Object.entries(timings)){
    samples.sort((a,b)=>a-b);
    count+=samples.length;
    const p=x=>+samples[Math.ceil(x*samples.length)-1].toFixed(2);
    stats[action]={n:samples.length,p50:p(.5),p95:p(.95),p99:p(.99)};
  }
  const {rows}=await db.query("select client_message_id,relationship_id from chat_messages where body=$1",[runId]);
  // A sustained run may cross local midnight. Validate each observed day.
  const keys=[...weights.keys()].map(k=>k.split("/"));
  const metrics=await db.query(`select relationship_id,measured_on::text,steps from progress_metrics
    join unnest($1::uuid[],$2::date[]) k(relationship_id,measured_on) using(relationship_id,measured_on)`,
    [keys.map(k=>k[0]),keys.map(k=>k[1])]);
  const final=Number((await db.query("select count(*) from chat_messages")).rows[0].count);
  const valid=!checkFailed && checked===messages.size && final-initial===messages.size && rows.length===messages.size &&
    rows.every(r=>messages.get(r.client_message_id)===r.relationship_id) && metrics.rowCount===weights.size &&
    metrics.rows.every(r=>weights.get(r.relationship_id+"/"+r.measured_on)===r.steps);
  journal?.finish(valid,errors);
  console.log(JSON.stringify({sha,dirty,tier:run.tier,users,seconds:elapsed,mode,resources,stats,count,rps:count/elapsed,errors,
    peakPool,peakWait,initial,final,checked,checkFailed,acknowledgedMessages:messages.size,latestMeasurements:weights.size,valid},null,2));
  if(!valid||Object.keys(errors).length) process.exitCode=1;
} finally {
  await db.end();
  await pool.end();
}
