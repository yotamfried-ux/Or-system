// Every assertion runs against two distinct authenticated runtime connections.
// Verify actual lock contention before releasing the first transaction.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {setTimeout as delay} from "node:timers/promises";
import {test} from "node:test";
import {Client} from "pg";
import {db,synthetic} from "../../scripts/verify/fixture.mjs";
import {isolatedDatabase} from "../../scripts/verify/guard.mjs";

test("ledger contention, conflicting replays, refund limit, reversal and rollback receipts",async t=>{
  const runtime=new URL(isolatedDatabase(process.env.CLOUD_SQL_DATABASE_URL));
  assert.equal(runtime.username,"or_runtime");
  assert.equal(runtime.port,new URL(db).port);
  process.env.PG_POOL_MAX="2";
  const {pool,withRequestContext}=await import("../../src/lib/cloudsql-client.ts");
  const audit=new Client({connectionString:db});
  await audit.connect();
  t.after(async()=>{await pool.end();await audit.end();});
  const account=coach=>synthetic(randomUUID()+"@e2e.or.test",randomUUID(),coach,coach);
  const owner=await account(true),client=await account(false);
  const rel=randomUUID(),id=randomUUID(),ref=randomUUID();
  await audit.query("insert into or_private.owner_grants(profile_id) values ($1)",[owner.id]);
  await audit.query("insert into public.coach_trainees(id,coach_id,trainee_id,active) values($1,$2,$3,true)",[rel,owner.id,client.id]);
  const today=(await audit.query("select or_private.today()::text d")).rows[0].d;
  const ctx=who=>({uid:who.id,role:"authenticated",claims:{sub:who.id,session_id:who.token.split(".")[0],
    role:"authenticated",aal:who===owner?"aal2":"aal1",amr:who===owner?[{method:"totp",timestamp:Math.floor(Date.now()/1000)}]:[]}});
  const payment=(amount,key=id)=>["select public.record_payment_v1($1,$2,null,$3,'ILS','cash',null,$4) v",[key,rel,amount,today]];
  const refund=(key,amount)=>["select public.record_refund_v1($1,$2,$3,$4,'synthetic') v",[key,id,amount,today]];
  const receipt=(kind,key)=>["select or_private.ledger_receipt($1,$2) v",[kind,key]];
  const reverse=(kind,key)=>["select public.reverse_ledger_entry_v1($1,$2,'synthetic correction') v",[kind,key]];
  const result=async(c,command)=>(await c.query(...command)).rows[0].v;
  const call=(command,who=owner)=>withRequestContext(ctx(who),c=>result(c,command));
  async function race(first,second,{rollback=false,error}={}) {
    let other,waiting=false;
    const primary=withRequestContext(ctx(owner),async c=>{
      const before=await result(c,first);
      const pid=(await c.query("select pg_backend_pid() p")).rows[0].p;
      other=call(second).then(value=>({value}),reason=>({reason}));
      const until=Date.now()+5000;
      while(Date.now()<until) {
        const locks=await audit.query(`select pid from pg_stat_activity
          where datname=current_database() and usename='or_runtime' and pid<>$1
          and $1=any(pg_blocking_pids(pid))`,[pid]);
        if(locks.rowCount===1) {waiting=true;break;}
        await delay(15);
      }
      if(rollback) throw Error("intentional rollback");
      return before;
    });
    let value;
    if(rollback) await assert.rejects(primary,/intentional rollback/);
    else value=await primary;
    const next=await other;
    assert.ok(waiting,"second runtime session must be blocked by the first");
    if(error) assert.deepEqual([next.reason?.code,next.reason?.message],error);
    else if(next.reason) throw next.reason;
    return [value,next.value];
  }
  const cancelled=randomUUID();
  assert.equal((await race(payment(500,cancelled),receipt("payment",cancelled),{rollback:true}))[1],false);
  await assert.rejects(call(payment(10000),client),{code:"42501"});
  const [first,replay]=await race(payment(10000),payment(10000));
  assert.deepEqual(first,replay);
  assert.equal(first.id,id);
  await race(payment(10000),payment(10001),{error:["23505","payment_request_conflict"]});
  assert.equal((await race(payment(10000),receipt("payment",id)))[1],true);
  const [original,duplicate]=await race(refund(ref,2500),refund(ref,2500));
  assert.deepEqual(original,duplicate);
  await race(refund(ref,2500),refund(ref,2501),{error:["23505","refund_request_conflict"]});
  const final=randomUUID();
  await race(refund(final,7500),refund(randomUUID(),1),{error:["22023","refund_exceeds_payment"]});
  assert.equal(await call(receipt("refund",final)),true);
  await assert.rejects(call(reverse("payment",id)),{message:"reverse_refunds_first"});
  const balances=async()=>(await audit.query(`
    select count(distinct p.id)::int payments, max(p.amount_minor)::int amount,
      count(r.id)::int refunds, sum(r.amount_minor)::int total,
      count(r.id) filter(where r.reversed_at is null)::int pending,
      bool_and(p.reversed_at is not null) reversed
    from public.payment_records p left join public.payment_refunds r on r.payment_id=p.id
    where p.relationship_id=$1`,[rel])).rows[0];
  const stored={payments:1,amount:10000,refunds:2,total:10000,pending:2,reversed:false};
  assert.deepEqual(await balances(),stored);
  const [a,b]=await race(reverse("refund",ref),reverse("refund",ref));
  assert.deepEqual(a,b);
  await call(reverse("refund",final));
  await race(reverse("payment",id),refund(randomUUID(),1),{error:["55000","payment_reversed"]});
  assert.deepEqual(await balances(),{...stored,pending:0,reversed:true});
});
