import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Client } from "pg";
import { admin, db, synthetic } from "../../scripts/verify/fixture.mjs";
import { buildSyntheticManifest } from "../load/synthetic-generator.mjs";

const uid = () => randomUUID();

async function withClient(fn) {
  const c = new Client({ connectionString: db });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

async function asRole(userId, fn) {
  return withClient(async (c) => {
    await c.query("BEGIN");
    await c.query("select set_config('role', 'authenticated', true)");
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, role: "authenticated", aal: "aal2" })]);
    try {
      const res = await fn(c);
      await c.query("COMMIT");
      return res;
    } catch (err) {
      await c.query("ROLLBACK");
      throw err;
    }
  });
}

test("data durability oracle: historical workout preservation, video race of 3, optimistic concurrency, ON DELETE RESTRICT, and >150 customer pagination", async () => {
  const coach = await synthetic("coach");
  const trainee = await synthetic("trainee");
  const relId = uid();
  const planId = uid();
  const planVerId = uid();
  const memId = uid();

  // Grant owner capability to coach & connect trainee with active online_premium membership
  await withClient(async (c) => {
    await c.query("insert into or_private.owner_grants (profile_id) values ($1) on conflict do nothing", [coach.id]);
    await c.query(
      "insert into public.coach_trainees (id, coach_id, trainee_id, active) values ($1, $2, $3, true)",
      [relId, coach.id, trainee.id]
    );
    await c.query(
      "insert into public.plans (id, code, title, tier, duration_days, session_allowance, price_minor, currency) values ($1, $2, 'אונליין פרימיום', 'online_premium', 30, 0, 55000, 'ILS')",
      [planId, `plan_${planId.slice(0, 8)}`]
    );
    await c.query(
      "insert into public.plan_versions (id, plan_id, version, title, tier, duration_days, session_allowance, price_minor, currency, status) values ($1, $2, 1, 'אונליין פרימיום', 'online_premium', 30, 0, 55000, 'ILS', 'published')",
      [planVerId, planId]
    );
    await c.query(
      "insert into public.memberships (id, relationship_id, plan_id, plan_version_id, tier, status, starts_on, ends_on, price_minor, currency) values ($1, $2, $3, $4, 'online_premium', 'active', current_date, current_date + 30, 55000, 'ILS')",
      [memId, relId, planId, planVerId]
    );
  });

  // 1. Exercise optimistic concurrency (save_exercise_v3)
  const exId = uid();
  const r1 = await asRole(coach.id, (c) =>
    c.query("select public.save_exercise_v3($1, 'סקוואט', 'רגליים', array['מוט'], 'לרדת מבוקר', 'קריסת ברכיים', 'Squat', 'גב ישר', 'lower_body', null) as res", [exId])
  );
  assert.equal(r1.rows[0].res.revision, 1);

  const r2 = await asRole(coach.id, (c) =>
    c.query("select public.save_exercise_v3($1, 'סקוואט עמוק', 'רגליים', array['מוט'], 'לרדת מבוקר', 'קריסת ברכיים', 'Deep Squat', 'גב ישר', 'lower_body', 1) as res", [exId])
  );
  assert.equal(r2.rows[0].res.revision, 2);

  await assert.rejects(
    () =>
      asRole(coach.id, (c) =>
        c.query("select public.save_exercise_v3($1, 'דריסה ישנה', 'רגליים', array['מוט'], 'x', 'y', 'Stale', 'z', 'lower_body', 1) as res", [exId])
      ),
    (err) => err.code === "PT409" && /exercise_revision_conflict/.test(err.message)
  );

  // 2. Program v1 -> completed workout -> Program v2 -> historical workout preserved
  const progId = uid();
  const workoutsV1 = [{
    uid: "w1",
    key: "A",
    name: "אימון A",
    classification: "full_body",
    groups: [{
      uid: "g1",
      type: "regular",
      exercises: [{ uid: "e1", exercise_id: exId, name: "סקוואט עמוק", sets: [{ reps: 8, rest_seconds: 90 }] }],
    }],
  }];
  const pub1 = await asRole(coach.id, (c) =>
    c.query("select public.publish_program_v1($1, 'תוכנית כוח', $2::jsonb, 0) as res", [progId, JSON.stringify(workoutsV1)])
  );
  assert.ok(pub1.rows[0].res);

  const assignId = uid();
  const cwId = uid();
  await withClient(async (c) => {
    const pv1 = await c.query("select id from public.program_versions where program_id = $1 and version = 1", [progId]);
    await c.query(
      "insert into public.program_assignments (id, relationship_id, coach_id, program_id, program_version_id, starts_on) values ($1, $2, $3, $4, $5, current_date)",
      [assignId, relId, coach.id, progId, pv1.rows[0].id]
    );
    await c.query(
      "insert into public.calendar_workouts (id, relationship_id, assignment_id, workout_key, scheduled_at, status) values ($1, $2, $3, 'A', now() - interval '1 day', 'completed')",
      [cwId, relId, assignId]
    );
    await c.query(
      "insert into public.workout_sessions (id, calendar_workout_id, relationship_id, program_version_id, status, completed_at) values ($1, $2, $3, $4, 'completed', now())",
      [uid(), cwId, relId, pv1.rows[0].id]
    );
  });

  // Publish v2 with different exercise name & reps
  const workoutsV2 = [{
    uid: "w1",
    key: "A",
    name: "אימון A מעודכן",
    classification: "full_body",
    groups: [{
      uid: "g1",
      type: "regular",
      exercises: [{ uid: "e1", exercise_id: exId, name: "לחיצת רגליים", sets: [{ reps: 15, rest_seconds: 60 }] }],
    }],
  }];
  await asRole(coach.id, (c) =>
    c.query("select public.publish_program_v1($1, 'תוכנית כוח v2', $2::jsonb, 1) as res", [progId, JSON.stringify(workoutsV2)])
  );

  // Verify historical workout_session still points to v1 (reps: 8, name: 'סקוואט עמוק')
  await withClient(async (c) => {
    const hist = await c.query(
      "select pv.version, pv.workouts from public.workout_sessions ws join public.program_versions pv on pv.id = ws.program_version_id where ws.calendar_workout_id = $1",
      [cwId]
    );
    assert.equal(hist.rows[0].version, 1);
    assert.equal(hist.rows[0].workouts[0].groups[0].exercises[0].sets[0].reps, 8);
  });

  // 3. Technique video weekly limit of 3 (4 concurrent reservations -> 3 succeed, 4th rejected with PT409)
  const videoAttempts = await Promise.allSettled(
    [0, 1, 2, 3].map(() =>
      asRole(trainee.id, (c) =>
        c.query("select public.reserve_private_media_v1($1, $2, 'technique_video', true, null, null)", [uid(), relId])
      )
    )
  );
  const succeeded = videoAttempts.filter((r) => r.status === "fulfilled");
  const rejected = videoAttempts.filter((r) => r.status === "rejected");
  assert.equal(succeeded.length, 3, "Exactly 3 technique video reservations should succeed");
  assert.equal(rejected.length, 1, "4th concurrent technique video reservation must be rejected");
  assert.equal(rejected[0].reason.code, "PT409");
  assert.match(rejected[0].reason.message, /technique_video_limit_reached/);

  // 4. ON DELETE RESTRICT prevents accidental CASCADE deletion of checkins/chat_messages
  await withClient(async (c) => {
    await c.query(
      "insert into public.chat_messages (id, relationship_id, sender_id, body) values ($1, $2, $3, 'בדיקת שימור')",
      [uid(), relId, trainee.id]
    );
    await assert.rejects(
      () => c.query("delete from public.coach_trainees where id = $1", [relId]),
      (err) => err.code === "23503"
    );
  });

  // 5. >150 customers pagination & count oracle (160 synthetic trainees)
  const manifest = buildSyntheticManifest({ tier: "S0", seed: 99123, overrideTrainees: 160 });
  await withClient(async (c) => {
    await c.query("BEGIN");
    for (const t of manifest.trainees) {
      await c.query(
        "insert into auth.users (id, email, encrypted_password, email_confirmed_at) values ($1, $2, 'hash', now()) on conflict do nothing",
        [t.userId, t.email]
      );
      await c.query(
        "insert into public.profiles (id, role, display_name) values ($1, 'trainee', $2) on conflict do nothing",
        [t.userId, t.name]
      );
      await c.query(
        "insert into public.coach_trainees (id, coach_id, trainee_id, active) values ($1, $2, $3, true) on conflict do nothing",
        [t.relationshipId, coach.id, t.userId]
      );
      await c.query(
        "insert into public.memberships (id, relationship_id, plan_id, plan_version_id, tier, status, starts_on, ends_on, price_minor, currency) values ($1, $2, $3, $4, $5, $6, current_date, current_date + 30, $7, 'ILS') on conflict do nothing",
        [t.membershipId, t.relationshipId, planId, planVerId, t.tier, t.status, t.payAmountMinor]
      );
    }
    await c.query("COMMIT");
  });

  const page7 = await asRole(coach.id, (c) =>
    c.query("select public.owner_customers_v1('{}'::jsonb, 'name', 150, 25) as res")
  );
  assert.equal(page7.rows[0].res.total, 161); // 160 synthetic + 1 initial trainee
  assert.equal(page7.rows[0].res.rows.length, 11); // rows 151..161 reachable!

  const countRes = await asRole(coach.id, (c) =>
    c.query("select public.owner_customers_count_v1('{}'::jsonb) as total")
  );
  assert.equal(Number(countRes.rows[0].total), 161);

  // 6. Payment idempotency under concurrent replay
  const payId = uid();
  const payCalls = await Promise.all(
    [0, 1, 2].map(() =>
      asRole(coach.id, (c) =>
        c.query("select public.record_payment_v1($1, $2, $3, 55000, 'ILS', 'bit', 'REF-IDEM-001', current_date, 'test')", [payId, relId, memId])
      )
    )
  );
  assert.equal(payCalls.length, 3);
  await withClient(async (c) => {
    const cnt = await c.query("select count(*)::int as n, coalesce(sum(amount_minor), 0)::int as s from public.payment_records where id = $1", [payId]);
    assert.equal(cnt.rows[0].n, 1);
    assert.equal(cnt.rows[0].s, 55000);
  });

  // Silence unused admin import lint if not needed
  assert.ok(admin);
});
