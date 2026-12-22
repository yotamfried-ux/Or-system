import {Client} from "pg";
import {readFileSync,statfsSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
import {isolatedDatabase} from "../../scripts/verify/guard.mjs";
import {passwordHash} from "../../src/server/credentials.mjs";

import {buildSyntheticManifest,deterministicUuid,SCALE_TIERS} from "./manifest.mjs";

const batchSql=readFileSync(new URL("seed-batch.sql",import.meta.url),"utf8");
const days={S0:365,S1:730,S2:1095,S2_10M:1095,S3:1825};
const tiers=["basic","premium","personal","group"];
const prices=[35000,55000,120000,85000];

async function initialize(db,m,coach,anchor,hash) {
  assert.equal((await db.query("select count(*) from auth.users")).rows[0].count,"0","use a fresh isolated cluster");
  await db.query(`create schema scale_test;
    create table scale_test.run(coach uuid primary key,anchor date,days int,seed int,tier text,trainees int,completed int);
    create table scale_test.objects(bucket text,path text,body bytea not null,primary key(bucket,path))`);
  await db.query("insert into scale_test.run values($1,$2,$3,$4,$5,$6,0)",[coach,anchor,days[m.tier],m.seed,m.tier,m.traineeCount]);
  await db.query("insert into auth.users(id,email,password_hash,email_confirmed_at) values($1,'scale-owner@example.invalid',$2,now())",[coach,hash]);
  await db.query("update profiles set role='coach',display_name='מאמנת סינתטית' where id=$1",[coach]);
  await db.query("insert into or_private.owner_grants(profile_id) values($1)",[coach]);
  for (const [i,t] of tiers.entries()) {
    await db.query("insert into plans(id,code,tier,title) values(md5('plan'||$1)::uuid,'scale_'||$1,$1,$1)",[t]);
    await db.query(`insert into plan_versions(id,plan_id,version,state,price_minor,currency,contract_months,effective_from,published_at,published_by,change_reason)
      values(md5('version'||$1::text)::uuid,md5('plan'||$1::text)::uuid,1,'published',$2,'ILS',6,$3::date-2000,now(),$4,'synthetic')`,[t,prices[i],anchor,coach]);
    await db.query(`insert into content_versions(id,kind,tier,version,content,approved_at)
      values(md5('terms'||$1)::uuid,'terms',$1,1,'{"title":"בדיקה בלבד","text":"בדיקה בלבד","disclaimer":"מסמך סינתטי בלבד"}',now())`,[t]);
  }
  await db.query(`
    insert into exercises(id,coach_id,name,category)
      select md5('exercise'||k)::uuid,coach,'תרגיל '||k,'בדיקה' from scale_test.run cross join generate_series(1,4) k;
    insert into programs(id,coach_id,name,latest_version) select md5('program'||coach)::uuid,coach,'תוכנית בדיקה',1 from scale_test.run;
    insert into program_versions(program_id,version,name,workouts,published_at)
      select id,1,name,jsonb_build_array(jsonb_build_object('key','A','name','אימון','classification','full_body','groups',
        (select jsonb_agg(jsonb_build_object('type','regular','exercises',jsonb_build_array(jsonb_build_object(
          'exercise_id',e.id,'display_name',e.name,'instructions',e.instructions,'sets',
          (select jsonb_agg(jsonb_build_object('reps',10,'rest_seconds',90)) from generate_series(1,3))
        ))) order by e.name) from exercises e))),anchor-days from programs cross join scale_test.run;
    insert into or_private.program_version_exercises(program_id,version,exercise_id)
      select p.id,1,e.id from programs p cross join exercises e;
    insert into or_private.job_runs(job,attempted_at,succeeded_at,outcome) values('engagement',now(),now(),'succeeded');
  `);
}

export async function verifyScale(db,m) {
  const n=m.traineeCount, e=m.expectedCounts,w=e.calendar_workouts;
  const expected={
    "auth.users":n+1,profiles:n+1,coach_trainees:n,plans:4,plan_versions:4,memberships:n,membership_events:n,
    consents:n,program_versions:1,program_assignments:n,calendar_workouts:w,workout_sessions:w,
    workout_items:w*4,workout_sets:w*12,progress_metrics:e.progress_metrics,
    protein_entries:m.trainees.reduce((s,t)=>s+(t.tier==="premium"?t.mCount:0),0),
    chat_messages:e.chat_messages,notifications:n,checkin_schedules:n,checkins:n,
    private_media:e.private_media,payment_records:e.payment_records,payment_refunds:Math.ceil(n/10),
    "or_private.audit_events":n,privacy_requests:Math.ceil(n/25),"auth.email_outbox":n,
    "or_private.export_jobs":Math.ceil(n/50),"or_private.job_runs":1
  };
  const actual={};
  for (const [table,count] of Object.entries(expected)) {
    actual[table]=Number((await db.query("select count(*) from "+table)).rows[0].count);
    assert.equal(actual[table],count,table);
  }
  const {rows:[s]}=await db.query(`select
    (select sum(amount_minor) from payment_records) gross,
    (select sum(amount_minor) from payment_refunds) refunds,
    (select count(*) from private_media m join scale_test.objects o on o.bucket=m.bucket_id and o.path=m.object_name
      where octet_length(o.body)>0) objects,
    (select count(*) from workout_sets where completed) completed,
    pg_database_size(current_database()) bytes`);
  assert.equal(Number(s.objects),e.private_media);
  assert.equal(Number(s.gross),m.expectedFinancials.grossMinor);
  assert.equal(Number(s.refunds),m.trainees.reduce((v,t)=>v+(t.index%10===0?t.payAmountMinor/2:0),0));
  assert.equal(Number(s.completed),w*12-3*m.trainees.reduce((v,t)=>v+Math.floor(t.wCount/9),0));
  return {actual,rows:Object.values(actual).reduce((a,b)=>a+b,0),...s};
}

export async function persist({tier="S0",seed=20261214,anchor="2026-12-14",overrideTrainees=null}={}) {
  const url=isolatedDatabase();
  assert(Object.hasOwn(SCALE_TIERS,tier) && Number.isSafeInteger(seed));
  assert(overrideTrainees===null || (Number.isSafeInteger(overrideTrainees)&&overrideTrainees>0&&overrideTrainees<=SCALE_TIERS[tier].trainees));
  const m=buildSyntheticManifest({tier,seed,overrideTrainees});
  const coach=deterministicUuid("coach",seed);
  const db=new Client({connectionString:url});
  await db.connect();
  try {
    const {rows:[env]}=await db.query(`select current_database() as db, host(inet_server_addr()) as host,
      current_setting('server_version_num')::int as version, pg_try_advisory_lock(14122026) as locked`);
    assert(env.locked && env.db==="or_verify" && env.host==="127.0.0.1" && Math.floor(env.version/10000)===15);
    const hash=await passwordHash(process.env.SCALE_TEST_PASSWORD||randomUUID());
    await db.query("begin");
    if (!(await db.query("select to_regclass('scale_test.run') as state")).rows[0].state)
      await initialize(db,m,coach,anchor,hash);
    const {rows:[run]}=await db.query("select *,anchor::text as date from scale_test.run");
    assert.deepEqual([run.coach,run.seed,run.tier,run.trainees,run.date],[coach,seed,tier,m.traineeCount,anchor]);
    await db.query("commit");
    for(let start=run.completed;start<m.traineeCount;start+=25) {
      if (tier==="S2_10M" && process.env.PGDATA) {
        const disk=statfsSync(process.env.PGDATA);
        assert(disk.bavail*disk.bsize>700*1024*1024,"Insufficient free space. Stop before next atomic batch.");
      }
      const batch=m.trainees.slice(start,start+25);
      await db.query("begin");
      await db.query("select set_config('test.cohort',$1,true),set_config('test.hash',$2,true)",[JSON.stringify(batch),hash]);
      await db.query(batchSql);
      await db.query("update scale_test.run set completed=$1",[start+batch.length]);
      await db.query("commit");
      console.error("Persisted",start+batch.length,"of",m.traineeCount);
    }
    await db.query("begin isolation level repeatable read read only");
    const result=await verifyScale(db,m);
    await db.query("commit");
    return {tier,seed,anchor,version:env.version,sha:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),
      dirty:!!execFileSync("git",["status","--porcelain"],{encoding:"utf8"}).trim(),...result};
  } finally {await db.end();}
}
