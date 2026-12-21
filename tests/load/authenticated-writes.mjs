// A dedicated fresh loopback fixture is required. pgData executes each RPC
// under the authenticated role in its own transaction and connection.
// This measures database workflows independently of HTTP and the app pool.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {randomUUID as uuid} from "node:crypto";
import {Client} from "pg";
import {db,synthetic} from "../../scripts/verify/fixture.mjs";
import {observe} from "./resources.mjs";
import {measure} from "./stages.mjs";

const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
const report={sha:git("rev-parse","HEAD"),dirty:Boolean(git("status","--porcelain")),stages:[]};
const fixture=new Client({connectionString:db});
const monitor=new Client({connectionString:db});
const query=async(sql,params=[])=>(await fixture.query(sql,params)).rows;
const size=25;
const concurrency=Number(process.env.WRITE_CONCURRENCY??10);
assert(Number.isInteger(concurrency) && concurrency>=1 && concurrency<=size);
const rows=Array.from({length:size},(_,i)=>({
  rel:uuid(),membership:uuid(),program:uuid(),assignment:uuid(),calendar:uuid(),schedule:uuid(),
  checkin:uuid(),set:uuid(),finish:uuid(),payment:uuid(),steps:5000+i,weight:20+i,amount:45000+i,
}));
async function call(actor,name,args) {
  const {data,error}=await actor.client.rpc(name,args);
  if(error) throw Object.assign(Error(name),{sqlState:error.code});
  return data;
}
async function stage(name,work,parallel=concurrency,count=size) {
  const result=await measure(report,name,parallel,count,async i=>{
    await work(rows[i%size],i);
    return true;
  });
  assert.deepEqual(result.errors,{},name+" failed");
}
const account=coach=>synthetic(uuid()+"@e2e.or.test",uuid(),coach,coach);
async function run() {
  const [empty]=await query(`select not exists(select from public.coach_trainees)
    and not exists(select from or_private.owner_grants) and not exists(select from public.payment_records)
    as fresh,or_private.today()::text as today`);
  assert(empty.fresh,"use a fresh isolated database");
  const {today}=empty;
  const coach=await account(true);
  await query("insert into or_private.owner_grants(profile_id) values($1)",[coach.id]);
  const plan=uuid(),version=uuid(),exercise=uuid();
  await query("insert into plans(id,code,tier,title) values($1,'load_premium','premium','Synthetic')",[plan]);
  await query(`insert into plan_versions(id,plan_id,version,state,price_minor,currency,contract_months,
    effective_from,published_at,published_by,change_reason) values($1,$2,1,'published',55000,'ILS',3,$3,now(),$4,'synthetic')`,
    [version,plan,today,coach.id]);
  for(const row of rows) {
    row.trainee=await account(false);
    await query("insert into coach_trainees(id,coach_id,trainee_id) values($1,$2,$3)",[row.rel,coach.id,row.trainee.id]);
    await query(`insert into checkin_schedules(id,coach_id,relationship_id,cadence,anchor_date,local_time,timezone)
      values($1,$2,$3,'monthly',$4::date-30,'09:00','Asia/Jerusalem')`,[row.schedule,coach.id,row.rel,today]);
    await query(`insert into checkins(id,relationship_id,schedule_id,scheduled_at,scheduled_date,timezone,period_start)
      values($1,$2,$3,now(),$4::date,'Asia/Jerusalem',$4::date-30)`,[row.checkin,row.rel,row.schedule,today]);
  }
  await call(coach,"save_exercise_v3",{p_id:exercise,p_name:"Synthetic",p_category:"legs",
    p_equipment:[],p_instructions:"",p_common_mistakes:"",p_name_en:"",p_key_points:"",p_notes:"",p_expected_revision:null});
  stop=await observe(monitor);
  await stage("membership",r=>call(coach,"start_membership_from_plan_v1",{
    p_relationship_id:r.rel,p_membership_id:r.membership,p_plan_version_id:version,p_starts_on:today}));
  await stage("publish",r=>call(coach,"publish_program_v1",{
    p_id:r.program,p_name:"Synthetic program",p_expected_version:0,p_workouts:[{
      key:"A",name:"Workout A",classification:"full_body",
      groups:[{type:"regular",exercises:[{exercise_id:exercise,sets:[{reps:8,rest_seconds:60}]}]}],
    }]}));
  await stage("assign",r=>call(coach,"assign_program_v1",{
    p_id:r.assignment,p_relationship_id:r.rel,p_program_id:r.program,p_program_version:1}));
  await stage("schedule",(r,i)=>call(coach,"schedule_workout_v1",{
    p_id:r.calendar,p_assignment_id:r.assignment,p_workout_key:"A",
    p_scheduled_at:new Date(Date.now()+(48+i)*3600000).toISOString(),p_time_zone:"Asia/Jerusalem"}));
  await stage("open",async r=>{
    const session=await call(r.trainee,"open_workout_v1",{p_calendar_workout_id:r.calendar});
    r.session=session.id;
    const item=await r.trainee.client.from("workout_items").select("id").eq("session_id",session.id).single();
    assert(!item.error && item.data.id);
    r.item=item.data.id;
  });
  const record=r=>call(r.trainee,"sync_workout_v1",{p_session_id:r.session,p_operation_id:r.set,
    p_base_revision:0,p_command:{type:"set",item_id:r.item,ordinal:1,reps:8,completed:true,weight_kg:r.weight}});
  await stage("record_set",async r=>{r.receipt=await record(r);assert.equal(r.receipt.revision,1);});
  await stage("complete",async r=>{
    const result=await call(r.trainee,"sync_workout_v1",{p_session_id:r.session,p_operation_id:r.finish,
      p_base_revision:1,p_command:{type:"finish",outcome:"completed"}});
    assert.equal(result.state,"completed");
  });
  await stage("replay_after_finish",async r=>assert.deepEqual(await record(r),r.receipt));
  await stage("metrics",r=>call(r.trainee,"record_progress_metrics_v2",{
    p_relationship_id:r.rel,p_measured_on:today,p_steps:r.steps,p_weight_kg:71,p_replace:true}));
  await stage("checkin",r=>call(r.trainee,"submit_checkin_v1",{p_checkin_id:r.checkin,
    p_answers:{weight_kg:71,average_steps:r.steps,protein_grams:110,energy:4,sleep:4,load:4,recovery:4,
      hunger:4,fullness:4,habits:4,pain:false,worked:"Synthetic",challenge:"Synthetic"}}));
  const pay=r=>call(coach,"record_payment_v1",{p_payment_id:r.payment,p_relationship_id:r.rel,
    p_membership_id:r.membership,p_amount_minor:r.amount,p_currency:"ILS",p_method:"bit",
    p_external_reference:null,p_received_on:today,p_note:"synthetic"});
  // Adjacent workers race the same payment ID.
  await stage("payment_pairs",(_,i)=>pay(rows[Math.floor(i/2)]),concurrency,2*size);
  const gross=rows.reduce((a,r)=>a+r.amount,0);
  await stage("financial_report",async()=>{
    const result=await call(coach,"financial_report_v1",{p_from:today,p_to:today,p_tier:"premium"});
    assert.equal(result.by_currency.ILS.received_gross_minor,gross);
  });
  const expected=rows.map(({trainee,receipt:_receipt,...r})=>({...r,person:trainee.id}));
  const [readback]=await query(`
    with expected as (select * from jsonb_to_recordset($1::jsonb) as e(
      rel uuid,person uuid,membership uuid,program uuid,assignment uuid,calendar uuid,session uuid,item uuid,
      "set" uuid,finish uuid,checkin uuid,payment uuid,steps int,weight int,amount int))
    select count(*)::int as matched,count(distinct e.rel)::int as relationships,
      (select count(*)::int from payment_records) as payments,
      (select sum(amount_minor)::int from payment_records) as gross,
      (select count(*)::int from or_private.workout_receipts) as receipts
    from expected e
    join coach_trainees r on r.id=e.rel and r.trainee_id=e.person and r.coach_id=$2
    join memberships m on m.id=e.membership and m.relationship_id=r.id and m.plan_version_id=$3 and m.status='active'
    join program_versions v on v.program_id=e.program and v.version=1
    join program_assignments a on a.id=e.assignment and a.relationship_id=r.id and a.program_id=v.program_id and a.program_version=1
    join calendar_workouts c on c.id=e.calendar and c.assignment_id=a.id and c.state='completed'
    join workout_sessions s on s.id=e.session and s.calendar_workout_id=c.id and s.state='completed' and s.revision=2
    join workout_sets w on w.session_id=s.id and w.item_id=e.item and w.ordinal=1 and w.reps=8 and w.completed and w.weight_kg=e.weight
    join or_private.workout_receipts u on u.session_id=s.id and u.operation_id=e."set" and u.base_revision=0
    join or_private.workout_receipts f on f.session_id=s.id and f.operation_id=e.finish and f.base_revision=1
    join progress_metrics g on g.relationship_id=r.id and g.measured_on=$4 and g.steps=e.steps
    join checkins h on h.id=e.checkin and h.relationship_id=r.id and h.status='submitted' and h.average_steps=e.steps
    join payment_records p on p.id=e.payment and p.relationship_id=r.id and p.membership_id=m.id and p.amount_minor=e.amount`,
    [JSON.stringify(expected),coach.id,version,today]);
  report.readback=readback;
  assert.deepEqual(readback,{matched:size,relationships:size,payments:size,gross,receipts:2*size});
}
let stop;
const start=performance.now();
try {
  await Promise.all([fixture.connect(),monitor.connect()]);
  await run();
} finally {
  try { if(stop) report.resources=await stop(); }
  finally { await Promise.all([fixture.end(),monitor.end()]); }
  report.elapsedMs=Math.round(performance.now()-start);
  console.log(JSON.stringify(report));
}
