import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { coachAndTrainee, laterTodayIso, login, rpc, sql, TZ, workoutToday } from "../e2e/fixtures";

// Dedicated disposable catalog only. A synthetic policy applies to every new
// Premium enrollment on this database, so keep this out of the shared E2E pool.
test("completed and partial history survives reassignment, library and membership changes", async ({ page, baseURL }) => {
  test.setTimeout(180_000);
  expect(process.env.ISOLATED_CATALOG_TEST).toBe("1");
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  const { coach, trainee, relationshipId } = await coachAndTrainee({ tier: "premium" });
  const w = await workoutToday(coach, relationshipId);
  const schedule = async (assignment: string, minute: number) => {
    const id = randomUUID();
    await rpc(coach.client, "schedule_workout_v1", {
      p_id: id, p_assignment_id: assignment, p_workout_key: "A", p_scheduled_at: laterTodayIso(minute), p_time_zone: TZ,
    });
    return id;
  };

  const finished = [w.calendarId, await schedule(w.assignmentId, 40)];
  for (const [index, id] of finished.entries()) {
    const { id: session } = await rpc<{ id: string }>(trainee.client, "open_workout_v1", { p_calendar_workout_id: id });
    const items = sql(`select id from workout_items where session_id='${session}' order by group_order,exercise_order`).split("\n");
    expect(items).toHaveLength(2);
    let revision = 0;
    for (const item of items) for (const ordinal of [1, 2]) {
      await rpc(trainee.client, "sync_workout_v1", {
        p_session_id: session, p_operation_id: randomUUID(), p_base_revision: revision,
        p_command: { type: "set", item_id: item, ordinal, completed: true, weight_kg: 30.5 + index + revision, reps: 9 + revision },
      });
      revision++;
    }
    await rpc(trainee.client, "sync_workout_v1", {
      p_session_id: session, p_operation_id: randomUUID(), p_base_revision: revision,
      p_command: { type: "finish", outcome: "completed" },
    });
  }

  const partial = await schedule(w.assignmentId, 50);
  await login(page, trainee);
  await page.goto("/app/workout/" + partial);
  await page.getByRole("button", { name: /התחלת אימון/ }).click();
  const weight = page.getByLabel("משקל בקילוגרם, סט 1").first();
  await weight.fill("47.5");
  await weight.blur();
  const reps = page.getByLabel(/חזרות, סט 1/).first();
  await reps.fill("13");
  await reps.blur();
  await page.getByRole("button", { name: /בוצע\?.*סט 1/ }).first().click();
  await expect(page.getByRole("status").filter({ hasText: "נשמר בשרת" }).first()).toBeVisible();
  await page.getByRole("button", { name: "סיום אימון" }).click();
  await page.getByRole("button", { name: "סיום חלקי ושמירה" }).click();
  await expect(page.getByRole("status").filter({ hasText: "האימון נשמר כחלקי" })).toBeVisible();

  // Independent SQL oracle includes *every* ordered set, session, item,
  // calendar entry, original assignment identity and immutable prescription.
  const snapshot = () => sql(`
    select jsonb_agg(jsonb_build_array(c,s,i,t,a.id,a.program_id,a.program_version,v)
                     order by c.id,i.group_order,i.exercise_order,t.ordinal)
    from calendar_workouts c join workout_sessions s on s.calendar_workout_id=c.id
    join workout_items i on i.session_id=s.id join workout_sets t on t.item_id=i.id and t.session_id=s.id
    join program_assignments a on a.id=c.assignment_id
    join program_versions v on v.program_id=a.program_id and v.version=a.program_version
    where c.assignment_id='${w.assignmentId}'`);
  const before = snapshot();
  expect(JSON.parse(before)).toHaveLength(12);
  expect(sql(`select string_agg(s.state||'/'||t.weight_kg||'/'||t.reps,',' order by c.scheduled_at,i.group_order,t.ordinal)
    from calendar_workouts c join workout_sessions s on s.calendar_workout_id=c.id
    join workout_items i on i.session_id=s.id join workout_sets t on t.item_id=i.id and t.session_id=s.id
    where c.assignment_id='${w.assignmentId}' and t.completed and c.state=s.state`))
    .toBe("completed/30.5/9,completed/31.5/10,completed/32.5/11,completed/33.5/12,completed/31.5/9,completed/32.5/10,completed/33.5/11,completed/34.5/12,partial/47.5/13");

  await rpc(coach.client, "publish_program_v1", {
    p_id: w.programId, p_expected_version: 1, p_name: "תוכנית מעודכנת",
    p_workouts: [{ key: "A", name: "אימון חדש", classification: "full_body",
      groups: [{ type: "regular", exercises: [{ exercise_id: w.exercises[0], sets: [{ reps: 16, rest_seconds: 45 }] }] }] }],
  });
  await rpc(coach.client, "end_program_assignment_v1", { p_id: w.assignmentId });
  const assignment = randomUUID();
  await rpc(coach.client, "assign_program_v1", { p_id: assignment, p_program_id: w.programId, p_program_version: 2, p_relationship_id: relationshipId });
  expect(snapshot()).toBe(before);
  await rpc(coach.client, "save_exercise_v3", {
    p_id: w.exercises[0], p_name: "שם חדש", p_category: "רגליים", p_equipment: [],
    p_instructions: "הנחיה חדשה", p_common_mistakes: "", p_expected_revision: 1,
  });
  const next = await schedule(assignment, 60);
  await page.goto("/app/workout/" + next);
  await expect(page.getByRole("heading", { name: "אימון חדש" })).toBeVisible();
  await page.getByRole("button", { name: /התחלת אימון/ }).click();
  await expect(page.getByLabel("חזרות, סט 1 (מתוכנן 16)")).toBeVisible();
  expect(sql(`select a.program_version||'/'||t.prescribed_reps||'/'||t.rest_seconds from workout_sessions s
    join calendar_workouts c on c.id=s.calendar_workout_id join program_assignments a on a.id=c.assignment_id
    join workout_sets t on t.session_id=s.id where c.id='${next}'`)).toBe("2/16/45");
  await rpc(coach.client, "set_exercise_archived_v2", { p_id: w.exercises[0], p_archived: true, p_expected_revision: 2 });
  expect(snapshot()).toBe(before);

  // Each failed DELETE rolls back its subtransaction. A successful delete
  // would raise and roll back the entire test statement.
  sql(`do $$ begin
    begin delete from programs where id='${w.programId}'; raise exception 'unprotected program'; exception when foreign_key_violation then null; end;
    begin delete from exercises where id='${w.exercises[0]}'; raise exception 'unprotected exercise'; exception when foreign_key_violation then null; end;
    end $$`);
  expect(snapshot()).toBe(before);

  const membership = randomUUID();
  const day = (offset: number) => sql(`select or_private.today()+${offset}`);
  sql(`insert into membership_policies(terms_id,freeze_max_days,freeze_notice_days,freeze_extends_term,approved_at)
    values (or_private.active_content('terms','premium'),14,3,true,now()) on conflict(terms_id) do nothing`);
  const plan = sql(`select v.id from plan_versions v join plans p on p.id=v.plan_id
    where p.tier='premium' and v.state='published' and v.available and v.freeze_allowed
    and v.effective_from<=or_private.today() and (v.effective_until is null or v.effective_until>or_private.today())
    order by v.effective_from desc,v.id limit 1`);
  const start = { p_membership_id: membership, p_relationship_id: relationshipId, p_starts_on: day(0) };
  if (plan) await rpc(coach.client, "start_membership_from_plan_v1", { ...start, p_plan_version_id: plan });
  else await rpc(coach.client, "start_membership_v1", { ...start, p_tier: "premium", p_initial_months: 3 });
  expect(snapshot()).toBe(before);
  async function change(revision: number, action: string, payload = {}) {
    await rpc(coach.client, "change_membership_v1", {
      p_membership_id: membership, p_request_id: randomUUID(), p_expected_revision: revision, p_action: action, p_payload: payload,
    });
    expect(snapshot()).toBe(before);
  }
  await change(0, "freeze", { starts_on: day(5), ends_on: day(8) });
  await change(1, "renew", { term_months: 1 });
  await change(2, "request_cancellation");

  for (const [id, result, state] of [[partial, "47.5 ק״ג · 13 חזרות", "כחלקי"], [finished[0], "30.5 ק״ג · 9 חזרות", "כמושלם"]]) {
    await page.goto("/app/program?part=history");
    const link = page.locator(`a[href="/app/workout/${id}"]`);
    await expect(link).toHaveAccessibleName(/לסיכום אימון בדיקה A/);
    await link.click();
    await expect(page.getByRole("heading", { name: "האימון נשמר " + state })).toBeVisible();
    await expect(page.getByRole("heading", { name: "סקוואט בדיקה" })).toBeVisible();
    await expect(page.getByText(result, { exact: false })).toBeVisible();
    await expect(page.getByText("הנחיה חדשה")).toHaveCount(0);
    await expect(page.locator("main input")).toHaveCount(0);
  }

  // Advance only this synthetic contract to its due date. Exercise the real
  // cancellation RPC without changing the database clock for other tests.
  sql(`update memberships set starts_on=or_private.today()-190,ends_on=or_private.today() where id='${membership}'`);
  await change(3, "cancel");
  expect(sql(`select status from memberships where id='${membership}'`)).toBe("cancelled");
  await rpc(coach.client, "close_relationship_v1", { p_relationship_id: relationshipId });
  expect(snapshot()).toBe(before);
  expect(sql(`select active from coach_trainees where id='${relationshipId}'`)).toBe("f");
  await page.goto("/app/workout/" + partial);
  await expect(page.getByText(/47\.5 ק״ג/)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "סקוואט בדיקה" })).toHaveCount(0);
});
