import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { isolatedDatabase } from "../../scripts/verify/guard.mjs";
import { signals, report } from "../../scripts/ops/health-signals.mjs";

const url = isolatedDatabase();
const jobs = ["engagement","membership","email_delivery","retention","media_deletion","export_purge"];

function capture() {
  const result = spawnSync(process.execPath, ["scripts/ops/health-signals.mjs"], {
    encoding:"utf8", timeout:60000, env:{ ...process.env, MONITOR_DATABASE_URL:url,
      MONITOR_BACKUP_AGE_HOURS:"17", MONITOR_BUDGET_PERCENT:"12", MONITOR_QUOTA_PERCENT:"23" },
  });
  assert.equal(result.stderr,"");
  assert.doesNotMatch(result.stdout,/private-canary|@|postgres:|token|recipient/i);
  const entries = result.stdout.trim().split("\n").map(line => JSON.parse(line));
  assert.equal(entries.length,29);
  return { status:result.status, alerts:entries.filter(e => e.severity === "ERROR").map(e => e.key) };
}

test("read-only monitor delivers failure and recovery records to an isolated log consumer",async()=>{
  const db = new Client({ connectionString:url });
  await db.connect();
  const prefix=randomUUID();
  try {
    // Require a dedicated, idle fixture. Never replace another run's heartbeats.
    assert.equal((await db.query("select count(*)::int n from or_private.job_runs")).rows[0].n,0);
    assert.equal((await db.query("select count(*)::int n from or_private.export_jobs")).rows[0].n,0);
    await db.query("begin");
    await db.query(`insert into or_private.job_runs(job,attempted_at,succeeded_at,outcome)
      select j,now()-interval '2 hours',now()-interval '2 hours','succeeded'
      from unnest($1::text[]) j`,[jobs]);
    await db.query("select public.record_job_run_v1('engagement',false,now())");
    await db.query(`insert into auth.email_outbox(idempotency_key,kind,subject,recipient_email,body_text,next_attempt_at)
      select $1||i,'security_notice','private-canary','private-canary@e2e.or.test','private-canary',now()-interval '30 minutes'
      from generate_series(1,21) i`,[prefix]);
    await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",[prefix,prefix+"@example.invalid"]);
    await db.query(`insert into or_private.export_jobs(id,owner_id,kind,filters,columns,state,expires_at)
      select gen_random_uuid(),$1,'customers','{"query":"private-canary"}',array['name'],'ready',
        now()-interval '30 minutes' from generate_series(1,51)`,[prefix]);
    await db.query("commit");
    try {
      const incident = capture();
      assert.equal(incident.status,2);
      for(const signal of ["expired_exports","oldest_expired_export_minutes","email_due","oldest_due_minutes","engagement_failed","engagement_age_minutes","email_delivery_age_minutes"]) {
        assert.ok(incident.alerts.includes(signal),signal);
      }
      assert.equal((await db.query("select public.purge_exports_v1() n")).rows[0].n,50);
      const remainder=capture();
      assert.ok(!remainder.alerts.includes("expired_exports"));
      assert.ok(remainder.alerts.includes("oldest_expired_export_minutes"));
      assert.equal((await db.query("select public.purge_exports_v1() n")).rows[0].n,1);
      await db.query("update auth.email_outbox set status='cancelled',cancelled_at=now() where idempotency_key like $1",[prefix+"%"]);
      await db.query("select public.record_job_run_v1(j,true,now()) from unnest($1::text[]) j",[jobs]);
      assert.deepEqual(capture(),{status:0,alerts:[]});
    } finally {
      await db.query("delete from or_private.export_jobs where owner_id=$1",[prefix]);
      await db.query("delete from auth.users where id=$1",[prefix]);
      await db.query("delete from auth.email_outbox where idempotency_key like $1",[prefix+"%"]);
      await db.query("delete from or_private.job_runs where job=any($1::text[])",[jobs]);
    }
  } finally { await db.end(); }
});

test("absent telemetry and external threshold breaches never become a healthy result",()=>{
  const counts={};
  const results=signals({jobs:jobs.map(job=>({job,outcome:"succeeded",age:0})),counts});
  assert.equal(report(results,()=>{}),3);
  const evidence=signals({jobs:[],counts:{lock_waiters:2,media_failures:1,export_failures:1,workout_mismatches:1}},
    {backup_age_hours:36,budget_percent:95,quota_percent:95});
  for (const key of ["lock_waiters","media_failures","export_failures","workout_mismatches","backup_age_hours","budget_percent","quota_percent"]) {
    assert.equal(evidence.find(e=>e.key===key)?.status,"alert");
  }
});
