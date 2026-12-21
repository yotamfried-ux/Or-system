import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Client } from "pg";
import { db, synthetic } from "../../scripts/verify/fixture.mjs";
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

async function rpc(client, fn, params) {
  const res = await client.rpc(fn, params);
  assert.equal(res.error, null, `${fn} failed: ${res.error?.code} ${res.error?.message}`);
  return res.data;
}

test("data durability oracle: historical workout preservation, video race of 3, optimistic concurrency, ON DELETE RESTRICT, and >150 customer pagination", async () => {
  const coach = await synthetic(`coach-oracle-${uid().slice(0, 8)}@example.com`, "OraclePass123!A", true, true);
  const trainee = await synthetic(`trainee-oracle-${uid().slice(0, 8)}@example.com`, "OraclePass123!A", false);
  const relId = uid();
  const memId = uid();
  let planId;
  let planVerId;

  await withClient(async (c) => {
    await c.query("insert into or_private.owner_grants (profile_id) values ($1) on conflict do nothing", [coach.id]);
    await c.query(
      "insert into public.coach_trainees (id, coach_id, trainee_id, active) values ($1, $2, $3, true)",
      [relId, coach.id, trainee.id]
    );
    const planRow = await c.query(
      "select p.id as plan_id, pv.id as version_id from public.plans p join public.plan_versions pv on pv.plan_id = p.id where p.tier = 'premium' and pv.state = 'published' limit 1"
    );
    if (planRow.rows.length > 0) {
      planId = planRow.rows[0].plan_id;
      planVerId = planRow.rows[0].version_id;
    } else {
      planId = uid();
      planVerId = uid();
      await c.query(
        "insert into public.plans (id, code, tier, title) values ($1, $2, 'premium', 'אונליין פרימיום')",
        [planId, `oracle_${planId.slice(0, 8)}`]
      );
      await c.query(
        "insert into public.plan_versions (id, plan_id, version, state, price_minor, currency, contract_months, effective_from, published_at, published_by, change_reason) values ($1, $2, 1, 'published', 55000, 'ILS', 3, current_date, now(), $3, 'oracle_seed')",
        [planVerId, planId, coach.id]
      );
    }
    await c.query(
      "insert into public.memberships (id, relationship_id, plan_version_id, tier, status, starts_on, ends_on, initial_months, price_minor, currency) values ($1, $2, $3, 'premium', 'active', current_date, current_date + 90, 3, 55000, 'ILS')",
      [memId, relId, planVerId]
    );
  });

  // 1. Exercise optimistic concurrency (save_exercise_v3)
  const exId = uid();
  const r1 = await rpc(coach.client, "save_exercise_v3", {
    p_id: exId, p_name: "סקוואט", p_category: "רגליים", p_equipment: ["מוט"],
    p_instructions: "לרדת מבוקר", p_common_mistakes: "קריסת ברכיים",
    p_name_en: "Squat", p_key_points: "גב ישר", p_notes: "", p_expected_revision: null,
  });
  assert.equal(r1.revision, 1);

  const r2 = await rpc(coach.client, "save_exercise_v3", {
    p_id: exId, p_name: "סקוואט עמוק", p_category: "רגליים", p_equipment: ["מוט"],
    p_instructions: "לרדת מבוקר", p_common_mistakes: "קריסת ברכיים",
    p_name_en: "Deep Squat", p_key_points: "גב ישר", p_notes: "", p_expected_revision: 1,
  });
  assert.equal(r2.revision, 2);

  const stale = await coach.client.rpc("save_exercise_v3", {
    p_id: exId, p_name: "דריסה ישנה", p_category: "רגליים", p_equipment: ["מוט"],
    p_instructions: "x", p_common_mistakes: "y",
    p_name_en: "Stale", p_key_points: "z", p_notes: "", p_expected_revision: 1,
  });
  assert.equal(stale.error?.code, "PT409");
  assert.match(stale.error?.message ?? "", /exercise_revision_conflict/);

  // 2. Program v1 -> completed workout -> Program v2 -> historical workout preserved
  const progId = uid();
  await rpc(coach.client, "publish_program_v1", {
    p_id: progId,
    p_name: "תוכנית כוח",
    p_expected_version: 0,
    p_workouts: [{
      key: "A",
      name: "אימון A",
      classification: "full_body",
      groups: [{ type: "regular", exercises: [{ exercise_id: exId, sets: [{ reps: 8, rest_seconds: 90 }] }] }],
    }],
  });

  const assignId = uid();
  const cwId = uid();
  await rpc(coach.client, "assign_program_v1", {
    p_id: assignId, p_relationship_id: relId, p_program_id: progId, p_program_version: 1,
  });
  await rpc(coach.client, "schedule_workout_v1", {
    p_id: cwId, p_assignment_id: assignId, p_workout_key: "A",
    p_scheduled_at: new Date(Date.now() + 48 * 3600_000).toISOString(), p_time_zone: "Asia/Jerusalem",
  });
  const session = await rpc(trainee.client, "open_workout_v1", { p_calendar_workout_id: cwId });
  const itemRow = await trainee.client.from("workout_items").select("id").eq("session_id", session.id).single();
  assert.equal(itemRow.error, null);
  await rpc(trainee.client, "sync_workout_v1", {
    p_session_id: session.id,
    p_operation_id: uid(),
    p_base_revision: 0,
    p_command: { type: "set", item_id: itemRow.data.id, ordinal: 1, reps: 8, completed: true, weight_kg: 60 },
  });

  const finish = {p_session_id:session.id, p_operation_id:uid(), p_base_revision:1,
    p_command:{type:"finish",outcome:"completed"}};
  const receipt = await rpc(trainee.client,"sync_workout_v1",finish);
  assert.equal(receipt.state,"completed");
  assert.deepEqual(await rpc(trainee.client,"sync_workout_v1",finish),receipt);

  // Publish v2 with different reps (15 instead of 8)
  await rpc(coach.client, "publish_program_v1", {
    p_id: progId,
    p_name: "תוכנית כוח v2",
    p_expected_version: 1,
    p_workouts: [{
      key: "A",
      name: "אימון A מעודכן",
      classification: "full_body",
      groups: [{ type: "regular", exercises: [{ exercise_id: exId, sets: [{ reps: 15, rest_seconds: 60 }] }] }],
    }],
  });

  const edits = await Promise.all(["A","B"].map(suffix=>coach.client.rpc("save_exercise_v3",{
    p_id:exId, p_name:"סקוואט "+suffix, p_category:"רגליים", p_equipment:["מוט"],
    p_instructions:"new", p_common_mistakes:"", p_name_en:"Squat", p_key_points:"", p_notes:"", p_expected_revision:2
  })));
  assert.equal(edits.filter(e=>e.data?.revision===3).length,1);
  assert.equal(edits.filter(e=>e.error?.code==="PT409").length,1);
  await rpc(coach.client,"assign_program_v1",{
    p_id:uid(),p_relationship_id:relId,p_program_id:progId,p_program_version:2
  });
  await rpc(coach.client,"set_exercise_archived_v2",{p_id:exId,p_archived:true,p_expected_revision:3});

  // Verify the original assignment & completed workout still point to v1 (reps: 8)
  await withClient(async (c) => {
    const sets = await c.query(`select s.state, ws.prescribed_reps, ws.reps,ws.weight_kg::int as kg,ws.completed,
        wi.prescribed_display_name as name from workout_sessions s join workout_items wi on wi.session_id=s.id
        join workout_sets ws on ws.session_id=s.id and ws.item_id=wi.id where s.id=$1`,[session.id]);
    assert.deepEqual(sets.rows,[{state:"completed",prescribed_reps:8,reps:8,kg:60,completed:true,name:"סקוואט עמוק"}]);
    const hist = await c.query(
      `select pa.program_version, pv.workouts
       from public.calendar_workouts cw
       join public.program_assignments pa on pa.id = cw.assignment_id
       join public.program_versions pv on pv.program_id = pa.program_id and pv.version = pa.program_version
       where cw.id = $1`,
      [cwId]
    );
    assert.equal(hist.rows[0].program_version, 1);
    assert.equal(hist.rows[0].workouts[0].groups[0].exercises[0].sets[0].reps, 8);
  });

  // 3. Technique video weekly limit of 3 (4 concurrent reservations -> 3 succeed, 4th rejected with PT409)
  const videoAttempts = await Promise.all(
    [0, 1, 2, 3].map(() =>
      trainee.client.rpc("reserve_private_media_v1", {
        p_media_id: uid(),
        p_relationship_id: relId,
        p_kind: "technique_video",
        p_share_with_coach: true,
      })
    )
  );
  const succeeded = videoAttempts.filter((r) => !r.error);
  const rejected = videoAttempts.filter((r) => r.error);
  assert.equal(succeeded.length, 3, "Exactly 3 technique video reservations should succeed");
  assert.equal(rejected.length, 1, "4th concurrent technique video reservation must be rejected");
  assert.equal(rejected[0].error.code, "PT429");
  assert.match(rejected[0].error.message, /weekly_video_limit/);

  // 4. ON DELETE RESTRICT prevents accidental CASCADE deletion of checkins/chat_messages
  await withClient(async (c) => {
    await c.query(
      "insert into public.chat_messages (id, relationship_id, sender_id, client_message_id, body) values ($1, $2, $3, $4, 'בדיקת שימור')",
      [uid(), relId, trainee.id, uid()]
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
        "insert into auth.users (id, email, password_hash, email_confirmed_at) values ($1, $2, 'hash', now()) on conflict do nothing",
        [t.userId, t.email]
      );
      await c.query(
        "insert into public.profiles (id, role, display_name) values ($1, 'trainee', $2) on conflict (id) do update set display_name = excluded.display_name",
        [t.userId, t.name]
      );
      await c.query(
        "insert into public.coach_trainees (id, coach_id, trainee_id, active) values ($1, $2, $3, true) on conflict do nothing",
        [t.relationshipId, coach.id, t.userId]
      );
      await c.query(
        "insert into public.memberships (id, relationship_id, plan_version_id, tier, status, starts_on, ends_on, initial_months, price_minor, currency) values ($1, $2, $3, $4, $5, current_date, current_date + 90, 3, $6, 'ILS') on conflict do nothing",
        [t.membershipId, t.relationshipId, planVerId, t.tier, t.status, t.payAmountMinor]
      );
    }
    await c.query("COMMIT");
  });

  const page7 = await rpc(coach.client, "owner_customers_v1", {
    p_filters: {}, p_sort: "name", p_offset: 150, p_limit: 25,
  });
  const totalCount = await rpc(coach.client, "owner_customers_count_v1", { p_filters: {} });
  assert.equal(Number(totalCount), page7.total);
  assert.ok(page7.total >= 161, `Expected at least 161 customers, got ${page7.total}`);
  assert.equal(page7.rows.length, Math.min(25, page7.total - 150));

  // 6. Payment idempotency under concurrent replay
  const payId = uid();
  const payCalls = await Promise.all(
    [0, 1, 2].map(() =>
      coach.client.rpc("record_payment_v1", {
        p_payment_id: payId, p_relationship_id: relId, p_membership_id: memId,
        p_amount_minor: 55000, p_currency: "ILS", p_method: "bit",
        p_external_reference: "REF-IDEM-001", p_received_on: new Date().toISOString().slice(0, 10), p_note: "test",
      })
    )
  );
  assert.equal(payCalls.filter((r) => !r.error).length, 3);
  await withClient(async (c) => {
    const cnt = await c.query("select count(*)::int as n, coalesce(sum(amount_minor), 0)::int as s from public.payment_records where id = $1", [payId]);
    assert.equal(cnt.rows[0].n, 1);
    assert.equal(cnt.rows[0].s, 55000);
  });
});
