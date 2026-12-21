// Fixed PRNG seeds control operations and amounts. Synthetic user and row
// identifiers are fresh on every run and never determine the operation sequence.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {test} from "node:test";
import {Client} from "pg";
import {db,synthetic} from "../../scripts/verify/fixture.mjs";
import {isolatedDatabase} from "../../scripts/verify/guard.mjs";

test("seeded ledger state machine checks identifiers, reversals and per-currency reports after each step",async t=>{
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
  const rel=randomUUID();
  await audit.query("insert into or_private.owner_grants(profile_id) values ($1)",[owner.id]);
  await audit.query("insert into public.coach_trainees(id,coach_id,trainee_id,active) values($1,$2,$3,true)",[rel,owner.id,client.id]);
  const today=(await audit.query("select or_private.today()::text d")).rows[0].d;
  const ctx=who=>({uid:who.id,role:"authenticated",claims:{sub:who.id,session_id:who.token.split(".")[0],
    role:"authenticated",aal:who===owner?"aal2":"aal1",amr:who===owner?[{method:"totp",timestamp:Math.floor(Date.now()/1000)}]:[]}});
  assert.equal((await audit.query("select count(*)::int n from public.payment_records")).rows[0].n,0);
  const run=(sql,args)=>withRequestContext(ctx(owner),async c=>(await c.query(sql,args)).rows[0].v);
  const pay=p=>run("select public.record_payment_v1($1,$2,null,$3,$4,'cash',null,$5) v",[p.id,rel,p.value,p.currency,today]);
  const refund=(p,r)=>run("select public.record_refund_v1($1,$2,$3,$4,'model') v",[r.id,p.id,r.value,today]);
  const reverse=(kind,obj)=>run("select public.reverse_ledger_entry_v1($1,$2,'model correction') v",[kind,obj.id]);
  const report=()=>run("select public.financial_report_v1($1,$1) v",[today]);
  const entries=[];
  const currencies=["ILS","USD","EUR"];
  const netRefund=p=>p.refunds.reduce((n,r)=>n+(r.reversed?0:r.value),0);
  async function reconcile() {
    const expected=entries.flatMap(p=>[
      [p.id,p.id,p.currency,p.value,p.reversed],
      ...p.refunds.map(r=>[r.id,p.id,p.currency,r.value,r.reversed])
    ]);
    const rows=await audit.query(`select id, id parent, currency, amount_minor::int amount, reversed_at is not null reversed
      from public.payment_records where relationship_id=$1 union all
      select r.id,p.id,p.currency,r.amount_minor::int,r.reversed_at is not null from public.payment_refunds r
      join public.payment_records p on p.id=r.payment_id where p.relationship_id=$1`,[rel]);
    const sort=(a,b)=>a[0].localeCompare(b[0]);
    assert.deepEqual(rows.rows.map(r=>[r.id,r.parent,r.currency,r.amount,r.reversed]).sort(sort),expected.sort(sort));
    const {by_currency:totals}=await report();
    for(const c of currencies) {
      const active=entries.filter(p=>p.currency===c&&!p.reversed);
      const gross=active.reduce((n,p)=>n+p.value,0);
      const returned=active.reduce((n,p)=>n+netRefund(p),0);
      const bucket=totals[c];
      if(gross===0&&!bucket) continue;
      assert.ok(bucket);
      assert.deepEqual([bucket.received_gross_minor,bucket.refunded_minor,bucket.net_received_minor],
        [gross,returned,gross-returned]);
    }
  }
  const coverage=new Set();
  for(const seed of [23,1979,31207,65537]) {
    let state=seed;
    const choose=n=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return Math.floor(state*n/4294967296);};
    for(let step=0;step<64;step++) {
      const active=entries.filter(p=>!p.reversed);
      const p=active[choose(active.length)];
      const op=step<3||!p?0:choose(7);
      const live=p?.refunds.filter(r=>!r.reversed)??[];
      if(op===0) {
        const next={id:randomUUID(),currency:currencies[step<3?step:choose(3)],value:100+choose(99900),reversed:false,refunds:[]};
        await pay(next);
        entries.push(next);
        coverage.add("pay");
      } else if(op===1) {
        await pay(p);
        coverage.add("repeat");
      } else if(op===2) {
        await assert.rejects(pay({...p,value:p.value+1}),{code:"23505",message:"payment_request_conflict"});
        coverage.add("conflict");
      } else if(op===3||op===4) {
        const room=p.value-netRefund(p);
        const r={id:randomUUID(),value:op===4||room===0?room+1:1+choose(room),reversed:false};
        if(r.value>room) {
          await assert.rejects(refund(p,r),{code:"22023",message:"refund_exceeds_payment"});
          coverage.add("excess");
        } else {
          await refund(p,r);
          await refund(p,r);
          p.refunds.push(r);
          coverage.add("refund");
        }
      } else if(op===5&&live.length) {
        const r=live[choose(live.length)];
        await reverse("refund",r);
        r.reversed=true;
        coverage.add("refund correction");
      } else if(live.length) {
        await assert.rejects(reverse("payment",p),{code:"55000",message:"reverse_refunds_first"});
        coverage.add("refusal");
      } else {
        await reverse("payment",p);
        p.reversed=true;
        coverage.add("payment correction");
      }
      await reconcile();
    }
  }
  assert.equal(coverage.size,8);
});
