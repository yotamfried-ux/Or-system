// Runs EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) on hot queries against a seeded
// ephemeral PostgreSQL 15 instance (>=5,000 users, >=200 coaches, >=200k rows).
// Never touches Cloud SQL or production databases.
import pg from "pg";

const MAX_EXEC_MS = 200;
const SEQ_SCAN_ROW_LIMIT = 10_000;
const COACH_COUNT = 200;
const TRAINEE_COUNT = 5_000;

function assertEphemeralDb(rawUrl) {
  if (process.env.OR_EPHEMERAL !== "1") {
    console.error("REFUSED: OR_EPHEMERAL=1 is required to run explain-hot-queries.mjs");
    process.exit(2);
  }
  if (!rawUrl) {
    console.error("REFUSED: OR_REVIEW_DB_URL is required");
    process.exit(2);
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    console.error("REFUSED: invalid OR_REVIEW_DB_URL");
    process.exit(2);
  }
  if (!["127.0.0.1", "localhost"].includes(parsed.hostname)) {
    console.error(`REFUSED: database host must be loopback, got ${parsed.hostname}`);
    process.exit(2);
  }
}

function collectSeqScans(planNode, tableRows, out = []) {
  if (!planNode || typeof planNode !== "object") return out;
  if (planNode["Node Type"] === "Seq Scan") {
    const rel = planNode["Relation Name"] ?? "unknown";
    const estRows = Math.max(
      Number(tableRows.get(rel) ?? 0),
      Number(planNode["Plan Rows"] ?? 0),
      Number(planNode["Actual Rows"] ?? 0),
    );
    out.push({ relation: rel, rows: Math.round(estRows), planRows: planNode["Plan Rows"] ?? 0 });
  }
  if (Array.isArray(planNode.Plans)) {
    for (const child of planNode.Plans) collectSeqScans(child, tableRows, out);
  }
  return out;
}

async function seedScaleDataset(client) {
  await client.query("begin");
  try {
    // 200 coaches + 5,000 trainees = 5,200 auth.users & profiles
    await client.query(`
      insert into auth.users (id, email, password_hash, email_confirmed_at)
      select md5('scale-coach-' || g)::uuid, 'scale-coach-' || g || '@example.invalid', 'scrypt:synthetic', now()
      from generate_series(1, ${COACH_COUNT}) g
      on conflict (id) do nothing
    `);
    await client.query(`
      insert into public.profiles (id, role, display_name)
      select md5('scale-coach-' || g)::uuid, 'coach', 'Scale Coach ' || g
      from generate_series(1, ${COACH_COUNT}) g
      on conflict (id) do update set role = excluded.role, display_name = excluded.display_name
    `);
    await client.query(`
      insert into auth.users (id, email, password_hash, email_confirmed_at)
      select md5('scale-trainee-' || g)::uuid, 'scale-trainee-' || g || '@example.invalid', 'scrypt:synthetic', now()
      from generate_series(1, ${TRAINEE_COUNT}) g
      on conflict (id) do nothing
    `);
    await client.query(`
      insert into public.profiles (id, role, display_name)
      select md5('scale-trainee-' || g)::uuid, 'trainee', 'Scale Trainee ' || g
      from generate_series(1, ${TRAINEE_COUNT}) g
      on conflict (id) do update set role = excluded.role, display_name = excluded.display_name
    `);

    // 5,000 coach_trainees relationships (25 per coach)
    await client.query(`
      insert into public.coach_trainees (id, coach_id, trainee_id, active, closed_at, created_at)
      select
        md5('scale-rel-' || g)::uuid,
        md5('scale-coach-' || (((g - 1) % ${COACH_COUNT}) + 1))::uuid,
        md5('scale-trainee-' || g)::uuid,
        (g % 10 <> 0),
        case when g % 10 = 0 then now() - ((g % 30) || ' days')::interval else null end,
        now() - ((g % 365) || ' days')::interval
      from generate_series(1, ${TRAINEE_COUNT}) g
      on conflict (id) do nothing
    `);

    // 200 programs + program_versions (deferred FK safe inside transaction)
    await client.query(`
      insert into public.programs (id, coach_id, name, latest_version)
      select md5('scale-prog-' || g)::uuid, md5('scale-coach-' || g)::uuid, 'Scale Program ' || g, 1
      from generate_series(1, ${COACH_COUNT}) g
      on conflict (id) do nothing
    `);
    await client.query(`
      insert into public.program_versions (program_id, version, name, workouts)
      select md5('scale-prog-' || g)::uuid, 1, 'v1', '[{"key":"A","name":"Workout A"}]'::jsonb
      from generate_series(1, ${COACH_COUNT}) g
      on conflict (program_id, version) do nothing
    `);

    // 5,000 program_assignments
    await client.query(`
      insert into public.program_assignments (id, relationship_id, program_id, program_version, assigned_at)
      select
        md5('scale-assign-' || g)::uuid,
        md5('scale-rel-' || g)::uuid,
        md5('scale-prog-' || (((g - 1) % ${COACH_COUNT}) + 1))::uuid,
        1,
        now() - ((g % 90) || ' days')::interval
      from generate_series(1, ${TRAINEE_COUNT}) g
      on conflict (id) do nothing
    `);

    // 100,000 calendar_workouts (20 per trainee)
    await client.query(`
      insert into public.calendar_workouts (id, relationship_id, assignment_id, workout_key, scheduled_at, time_zone, state, revision)
      select
        md5('scale-cw-' || t || '-' || w)::uuid,
        md5('scale-rel-' || t)::uuid,
        md5('scale-assign-' || t)::uuid,
        'A',
        now() + (((w - 10) * 2 + (t % 3)) || ' days')::interval,
        'Asia/Jerusalem',
        case when w % 10 = 0 then 'cancelled' when w < 10 then 'completed' else 'planned' end,
        0
      from generate_series(1, ${TRAINEE_COUNT}) t
      cross join generate_series(1, 20) w
      on conflict (id) do nothing
    `);

    // 50,000 progress_metrics (10 per trainee)
    await client.query(`
      insert into public.progress_metrics (relationship_id, measured_on, weight_kg, steps, body_fat_percent, circumferences_cm)
      select
        md5('scale-rel-' || t)::uuid,
        (current_date - (m * 7))::date,
        (60 + (t % 25) + m * 0.1)::numeric(6,2),
        7000 + (m * 250),
        (20 + (t % 10))::numeric(5,2),
        '{}'::jsonb
      from generate_series(1, ${TRAINEE_COUNT}) t
      cross join generate_series(1, 10) m
      on conflict (relationship_id, measured_on) do nothing
    `);

    // 60,000 chat_messages (12 per trainee)
    await client.query(`
      insert into public.chat_messages (relationship_id, sender_id, client_message_id, body, created_at)
      select
        md5('scale-rel-' || t)::uuid,
        case when m % 2 = 0 then md5('scale-trainee-' || t)::uuid else md5('scale-coach-' || (((t - 1) % ${COACH_COUNT}) + 1))::uuid end,
        md5('scale-cmsg-' || t || '-' || m)::uuid,
        'Synthetic message ' || m,
        now() - ((m * 6) || ' hours')::interval
      from generate_series(1, ${TRAINEE_COUNT}) t
      cross join generate_series(1, 12) m
      on conflict (relationship_id, sender_id, client_message_id) do nothing
    `);

    // 25,000 notifications (5 per trainee)
    await client.query(`
      insert into public.notifications (recipient_id, relationship_id, kind, dedupe_key, urgency, created_at, read_at)
      select
        md5('scale-coach-' || (((t - 1) % ${COACH_COUNT}) + 1))::uuid,
        md5('scale-rel-' || t)::uuid,
        case when n = 1 then 'pain_reported' when n = 2 then 'checkin_low' else 'membership_ending' end,
        'scale:' || t || ':' || n,
        case when n = 1 then 'urgent' else 'attention' end,
        now() - ((n * 12 + (t % 24)) || ' hours')::interval,
        case when n >= 4 then now() else null end
      from generate_series(1, ${TRAINEE_COUNT}) t
      cross join generate_series(1, 5) n
      on conflict (recipient_id, relationship_id, kind, dedupe_key) do nothing
    `);

    // 5,000 memberships
    await client.query(`
      insert into public.memberships (relationship_id, tier, starts_on, ends_on, initial_months, status)
      select
        md5('scale-rel-' || t)::uuid,
        case when t % 4 = 0 then 'premium' when t % 4 = 1 then 'personal' when t % 4 = 2 then 'group' else 'basic' end,
        (current_date - 90)::date,
        (current_date + (t % 60) + 1)::date,
        case when t % 2 = 0 then 6 else 3 end,
        case when t % 10 = 0 then 'expired' else 'active' end
      from generate_series(1, ${TRAINEE_COUNT}) t
    `);

    // 15,000 group_sessions (75 per coach)
    await client.query(`
      insert into public.group_sessions (id, coach_id, label, scheduled_at, time_zone, state)
      select
        md5('scale-gs-' || c || '-' || s)::uuid,
        md5('scale-coach-' || c)::uuid,
        'Group Session ' || s,
        now() + (((s - 30) * 6) || ' hours')::interval,
        'Asia/Jerusalem',
        case when s % 10 = 0 then 'cancelled' else 'planned' end
      from generate_series(1, ${COACH_COUNT}) c
      cross join generate_series(1, 75) s
      on conflict (id) do nothing
    `);

    await client.query("commit");
  } catch (err) {
    await client.query("rollback");
    throw err;
  }

  await client.query(`
    analyze public.profiles, public.coach_trainees, public.programs, public.program_versions,
      public.program_assignments, public.calendar_workouts, public.progress_metrics,
      public.chat_messages, public.notifications, public.memberships, public.group_sessions
  `);
}

async function main() {
  const dbUrl = process.env.OR_REVIEW_DB_URL;
  assertEphemeralDb(dbUrl);

  const client = new pg.Client({ connectionString: dbUrl });
  await client.connect();
  try {
    await seedScaleDataset(client);

    const { rows: statsRows } = await client.query(`
      select relname, reltuples::bigint as est_rows
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'
    `);
    const tableRows = new Map(statsRows.map((r) => [r.relname, Number(r.est_rows)]));
    const totalHotRows = [
      "profiles",
      "coach_trainees",
      "programs",
      "program_versions",
      "program_assignments",
      "calendar_workouts",
      "progress_metrics",
      "chat_messages",
      "notifications",
      "memberships",
      "group_sessions",
    ].reduce((sum, name) => sum + (tableRows.get(name) ?? 0), 0);

    const sampleCoachId = (await client.query("select md5('scale-coach-1')::uuid as id")).rows[0].id;
    const sampleRelId = (await client.query("select md5('scale-rel-1')::uuid as id")).rows[0].id;
    const sampleRelIds = (await client.query("select array_agg(md5('scale-rel-' || g)::uuid) as ids from generate_series(1, 25) g")).rows[0].ids;

    const queries = [
      {
        name: "coach_clients_page",
        sql: `select ct.id, ct.trainee_id, ct.active, p.display_name
              from public.coach_trainees ct
              left join public.profiles p on p.id = ct.trainee_id
              where ct.coach_id = $1
              order by ct.created_at desc, ct.id
              limit 50 offset 0`,
        params: [sampleCoachId],
      },
      {
        name: "coach_client_by_id",
        sql: `select ct.id, ct.trainee_id, ct.active, p.display_name
              from public.coach_trainees ct
              left join public.profiles p on p.id = ct.trainee_id
              where ct.coach_id = $1 and ct.id = $2
              limit 1`,
        params: [sampleCoachId, sampleRelId],
      },
      {
        name: "attention_queue_notifications",
        sql: `select id, relationship_id, kind, dedupe_key, urgency, created_at
              from public.notifications
              where read_at is null and kind = any($1::text[])
              order by created_at desc
              limit 200`,
        params: [["pain_reported", "checkin_low", "membership_ending"]],
      },
      {
        name: "attention_queue_memberships",
        sql: `select id, relationship_id, ends_on, status
              from public.memberships
              where status = 'active' and ends_on <= (current_date + 14)
              order by ends_on asc
              limit 200`,
        params: [],
      },
      {
        name: "today_agenda_calendar_workouts",
        sql: `select id, relationship_id, scheduled_at, state
              from public.calendar_workouts
              where scheduled_at >= date_trunc('day', now())
                and scheduled_at < date_trunc('day', now()) + interval '1 day'
                and state <> 'cancelled'
              order by scheduled_at asc, id
              limit 200`,
        params: [],
      },
      {
        name: "today_agenda_group_sessions",
        sql: `select id, coach_id, label, scheduled_at
              from public.group_sessions
              where scheduled_at >= date_trunc('day', now())
                and scheduled_at < date_trunc('day', now()) + interval '1 day'
                and state = 'planned'
              order by scheduled_at asc, id
              limit 200`,
        params: [],
      },
      {
        name: "client_rows_notifications",
        sql: `select id, relationship_id, kind
              from public.notifications
              where relationship_id = any($1::uuid[])
                and read_at is null
                and kind = any($2::text[])`,
        params: [sampleRelIds, ["pain_reported", "checkin_low"]],
      },
      {
        name: "client_profile_upcoming_workouts",
        sql: `select id, scheduled_at, state, workout_key, assignment_id, revision
              from public.calendar_workouts
              where relationship_id = $1
                and scheduled_at >= now()
                and state in ('planned', 'in_progress')
              order by scheduled_at asc
              limit 8`,
        params: [sampleRelId],
      },
      {
        name: "client_profile_past_workouts",
        sql: `select id, scheduled_at, state, workout_key, assignment_id, revision
              from public.calendar_workouts
              where relationship_id = $1
                and scheduled_at < now()
              order by scheduled_at desc
              limit 10`,
        params: [sampleRelId],
      },
      {
        name: "client_profile_metrics",
        sql: `select measured_on, weight_kg, steps, body_fat_percent, circumferences_cm
              from public.progress_metrics
              where relationship_id = $1
              order by measured_on desc
              limit 8`,
        params: [sampleRelId],
      },
      {
        name: "chat_messages_page",
        sql: `select id, sender_id, body, created_at
              from public.chat_messages
              where relationship_id = $1
              order by created_at desc, id desc
              limit 50`,
        params: [sampleRelId],
      },
    ];

    const results = [];
    let failed = false;

    for (const q of queries) {
      const { rows } = await client.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${q.sql}`, q.params);
      const doc = rows[0]["QUERY PLAN"][0];
      const execMs = Number(doc["Execution Time"] ?? 0);
      const planMs = Number(doc["Planning Time"] ?? 0);
      const seqScans = collectSeqScans(doc.Plan, tableRows).filter((s) => s.rows > SEQ_SCAN_ROW_LIMIT);
      const ok = seqScans.length === 0 && execMs <= MAX_EXEC_MS;
      if (!ok) failed = true;
      results.push({
        query: q.name,
        executionMs: Number(execMs.toFixed(2)),
        planningMs: Number(planMs.toFixed(2)),
        sharedHitBlocks: doc.Plan["Shared Hit Blocks"] ?? 0,
        sharedReadBlocks: doc.Plan["Shared Read Blocks"] ?? 0,
        largeSeqScans: seqScans,
        passed: ok,
      });
    }

    const report = {
      seed: { coaches: COACH_COUNT, trainees: TRAINEE_COUNT, totalUsers: COACH_COUNT + TRAINEE_COUNT, totalHotRows },
      thresholds: { maxExecMs: MAX_EXEC_MS, seqScanRowLimit: SEQ_SCAN_ROW_LIMIT },
      queries: results,
      passed: !failed && totalHotRows >= 200_000,
    };

    console.log(JSON.stringify(report, null, 2));
    if (!report.passed) process.exit(1);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
