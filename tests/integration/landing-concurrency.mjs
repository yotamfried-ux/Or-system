import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID,randomBytes} from "node:crypto";
import {setTimeout as pause} from "node:timers/promises";
import {Client} from "pg";
import {isolatedDatabase} from "../../scripts/verify/guard.mjs";

async function pair(t) {
  const sessions=[];
  for(let i=0;i<2;i++) {
    const db=new Client({connectionString:isolatedDatabase()});
    await db.connect();
    sessions.push(db);
    t.after(()=>db.end());
    await db.query("set statement_timeout='8s'");
    assert.ok((await db.query("select (public.landing_page_v1()->>'published')::boolean live")).rows[0].live,
      "requires an isolated seeded site");
  }
  return sessions;
}

const send=async(db,source,id=randomUUID(),notice=1)=>{
  const {rows}=await db.query("select public.submit_lead_v1($1,'פנייה לבדיקה','email','contact@example.invalid',null,null,$2,$3) result",[id,notice,source]);
  return rows[0].result;
};

async function overlap(first,second,operation) {
  // Commit only after the competing session has reached a lock or returned.
  // No sleeps used to decide which request won.
  let finished=false;
  const other=operation().then(data=>({data}),error=>({code:error.code})).finally(()=>{finished=true;});
  try {
    for(let n=0;n<100&&!finished;n++) {
      const {rows}=await first.query("select pg_backend_pid()=any(pg_blocking_pids($1)) waiting",[second.processID]);
      if(rows[0].waiting) break;
      await pause(10);
      if(n===99) assert.fail("second submission did not reach the transaction");
    }
  } finally {await first.query("commit");}
  return other;
}

test("simultaneous matching lead submissions share one receipt",async t=>{
  const [first,second]=await pair(t);
  const source=randomBytes(32).toString("hex"),id=randomUUID();
  await first.query("begin");
  const original=await send(first,source,id);
  const replay=await overlap(first,second,()=>send(second,source,id));
  assert.deepEqual(replay,{data:{...original,replayed:true}});
  assert.equal((await first.query("select count(*)::int n from landing_leads where source_hash=$1",[source])).rows[0].n,1);
});

test("a changed privacy notice cannot replay an earlier receipt",async t=>{
  const [db]=await pair(t);
  const source=randomBytes(32).toString("hex"),id=randomUUID();
  await send(db,source,id);
  await assert.rejects(send(db,source,id,2),{code:"23505"});
});

test("the last remaining lead slot can be accepted only once",async t=>{
  const [first,second]=await pair(t);
  const source=randomBytes(32).toString("hex");
  for(let i=0;i<4;i++) await send(first,source);
  await first.query("begin");
  await send(first,source);
  const result=await overlap(first,second,()=>send(second,source));
  assert.equal(result.code,"PT429");
  assert.equal((await first.query("select count(*)::int n from landing_leads where source_hash=$1",[source])).rows[0].n,5);
});
