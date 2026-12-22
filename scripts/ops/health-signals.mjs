// Operator-side read-only check. No public route, automatic provisioning or
// outbound notification. Emit only allowlisted numerical aggregates and codes.
import { pathToFileURL } from "node:url";
import { Client } from "pg";

const intervals = {
  email_delivery: 5, engagement: 10, membership: 60, retention: 24*60,
  media_deletion: 60, export_purge: 10,
};
const limits = {
  lock_waiters: 0, connection_percent: 80, email_due: 20, oldest_due_minutes: 10,
  expired_leases: 0, dead_letters: 0, export_failures: 0, stalled_exports: 0,
  expired_exports: 50, oldest_expired_export_minutes: 20, membership_due: 100,
  media_failures: 0, stale_deletions: 0, workout_mismatches: 0,
};
const external = { backup_age_hours: 26, budget_percent: 80, quota_percent: 80 };
const aggregates = `
  with due as (
    select next_attempt_at from auth.email_outbox
    where status in ('failed','queued') and next_attempt_at<=now()
    order by next_attempt_at limit 1001
  ), expired as (
    select expires_at from or_private.export_jobs
    where state='ready' and expires_at<=now() order by expires_at,id limit 1001
  )
  select
    (select count(*)::int from expired) expired_exports,
    coalesce((select floor(extract(epoch from now()-min(expires_at))/60)::int from expired),0) oldest_expired_export_minutes,
    (select count(*)::int from (
      select 1 from public.memberships m join public.coach_trainees r on r.id=m.relationship_id and r.active
      where m.status='active' and m.ends_on<=(now() at time zone 'Asia/Jerusalem')::date limit 1001
    ) pending) membership_due,
    (select count(*)::int from pg_locks where not granted) lock_waiters,
    ceil(100.0*(select sum(numbackends) from pg_stat_database)/current_setting('max_connections')::int)::int connection_percent,
    (select count(*)::int from due) email_due,
    coalesce((select floor(extract(epoch from now()-min(next_attempt_at))/60)::int from due),0) oldest_due_minutes,
    (select count(*)::int from auth.email_outbox where status='sending' and locked_until<=now()) expired_leases,
    (select count(*)::int from auth.email_outbox where dead_lettered_at>=now()-interval '1 hour') dead_letters,
    (select count(*)::int from or_private.export_jobs where state='failed' and finished_at>=now()-interval '1 hour') export_failures,
    (select count(*)::int from or_private.export_jobs where state='generating' and created_at<now()-interval '15 minutes') stalled_exports,
    (select count(*)::int from public.private_media where state='failed' and updated_at>=now()-interval '1 hour') media_failures,
    (select count(*)::int from or_private.media_deletion_approvals d join public.private_media m on m.id=d.media_id
       where m.state='deletion_pending' and d.next_attempt_at < now()-interval '2 hours') stale_deletions,
    (select count(*)::int from public.workout_sessions s join public.calendar_workouts c on c.id=s.calendar_workout_id
       where s.finished_at>=now()-interval '1 hour' and s.state<>c.state) workout_mismatches`;

export async function sample(client) {
  await client.query("begin isolation level repeatable read read only");
  try {
    await client.query("set local lock_timeout='500ms'");
    await client.query("set local statement_timeout='5s'");
    // Incomplete RLS visibility must fail instead of returning a healthy zero.
    await client.query("set local row_security=off");
    const jobs = await client.query(`select job,outcome,
      floor(extract(epoch from now()-succeeded_at)/60)::int age from or_private.job_runs
      where job=any($1::text[])`, [Object.keys(intervals)]);
    const { rows } = await client.query(aggregates);
    return { jobs: jobs.rows, counts: rows[0] };
  } finally {
    await client.query("rollback");
  }
}

export function signals({ jobs, counts }, cloud = {}) {
  const results = [];
  function check(key, value, max) {
    const known = Number.isFinite(value) && value >= 0;
    results.push({ key, value: known ? value : null, max, status: !known ? "unknown" : value > max ? "alert" : "ok" });
  }
  for (const [job, minutes] of Object.entries(intervals)) {
    const run = jobs.find(row => row.job === job);
    // Allow one hour of DST variation for local daily schedules.
    check(job + "_age_minutes", run?.age, minutes*2 + (minutes === 1440 ? 60 : 0));
    check(job + "_failed", run?.outcome === "succeeded" ? 0 : 1, 0);
  }
  for (const [key,max] of Object.entries(limits)) check(key, counts[key], max);
  for (const [key,max] of Object.entries(external)) check(key, cloud[key], max);
  return results;
}

export function report(results, write = console.log) {
  for (const result of results) {
    write(JSON.stringify({ event: "operational_signal", severity:
      result.status === "alert" ? "ERROR" : result.status === "unknown" ? "WARNING" : "INFO", ...result }));
  }
  return results.some(r => r.status === "alert") ? 2 : results.some(r => r.status === "unknown") ? 3 : 0;
}

async function main() {
  if (!process.env.MONITOR_DATABASE_URL) throw Error("Separate monitoring connection required");
  const client = new Client({ connectionString: process.env.MONITOR_DATABASE_URL, connectionTimeoutMillis: 5000 });
  try {
    await client.connect();
    const cloud = Object.fromEntries(Object.keys(external).map(key => {
      const raw = process.env["MONITOR_" + key.toUpperCase()];
      return [key, raw?.trim() ? Number(raw) : null];
    }));
    process.exitCode = report(signals(await sample(client), cloud));
  } finally {
    await client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {
    console.error(JSON.stringify({ event: "operational_probe_failed", severity: "ERROR" }));
    process.exitCode = 1;
  });
}
