import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "./test";
import { auditState, reflow } from "../accessibility/check";
import { coachAndTrainee, ensureLocalDayHeadroom, laterTodayIso, login, rpc, sql, TZ, type Account } from "./fixtures";

// Seconds, a range and three in a row on the trainee's screen, and a program that is replaced while her phone is offline.
type Set = { reps?: number; reps_max?: number; seconds?: number; rest_seconds: number };
const plan = (ids: string[], plank: Set = { seconds: 30, rest_seconds: 0 }) => [{ uid: "w", id: "0d9f1a4e-6b1c-4b52-9c55-0a5f6c1f7a01", key: "A", name: "אימון מדידות", classification: "full_body", groups: [
  { uid: "g1", type: "triset", exercises: [["פלאנק", plank], ["גשר", { reps: 8, reps_max: 12, rest_seconds: 0 }], ["לאנג׳", { reps: 10, rest_seconds: 60 }]].map(([name, set], i) => ({ uid: `e${i}`, exercise_id: ids[i], name, sets: [set, set] })) }] }];
/** What the coach's builder does: a draft that is sent. */
async function sendTo(coach: Account, rel: string, workouts: unknown, replaces: string[] = []) {
  const run = (body: string) => sql(`begin; select set_config('request.jwt.claims',json_build_object('role','authenticated','sub','${coach.id}','aal','aal1','session_id',(select id from auth.sessions where user_id='${coach.id}' and not_after>now() order by not_after desc limit 1))::text,true),set_config('request.jwt.claim.sub','${coach.id}',true); set local role authenticated; ${body}; commit;`);
  const json = JSON.stringify(workouts).replaceAll("'", "''");
  const stored = JSON.stringify((workouts as { groups: { exercises: { name: string }[] }[] }[]).map((w) => ({ ...w, uid: undefined, groups: w.groups.map((g) => ({ ...g, uid: undefined, exercises: g.exercises.map((e) => ({ ...e, uid: undefined, name: undefined })) })) }))).replaceAll("'", "''");
  run(`select or_private.save_program_draft('${rel}',0,'${randomUUID()}','תוכנית מדידות','${json}'::jsonb,false,'new',null,null)`);
  run(`select or_private.send_program_draft('${randomUUID()}','${rel}',1,'תוכנית מדידות','${stored}'::jsonb,false,array[${replaces.map((x) => `'${x}'`).join(",")}]::uuid[])`);
  return sql(`select id from program_assignments where relationship_id='${rel}' and ended_at is null`);
}
async function ready() {
  await ensureLocalDayHeadroom();
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee();
  const ids = ["פלאנק", "גשר", "לאנג׳"].map((n) => sql(`insert into public.exercises(id,coach_id,name,category) values(gen_random_uuid(),'${coach.id}','${n}','רגליים') returning id`).split("\n")[0]);
  sql(`insert into trainee_preferences(relationship_id,welcome_seen,tour_seen) values('${rel}',true,true) on conflict(relationship_id) do update set welcome_seen=true,tour_seen=true`);
  const assignment = await sendTo(coach, rel, plan(ids));
  return { coach, trainee, rel, ids, assignment };
}
const book = async (coach: Account, assignment: string, minutes: number) => { const id = randomUUID(); await rpc(coach.client, "schedule_workout_v1", { p_id: id, p_assignment_id: assignment, p_workout_key: "A", p_scheduled_at: laterTodayIso(minutes), p_time_zone: TZ }); return id; };
const open = async (trainee: Account, calendar: string) => (await rpc<{ id: string }>(trainee.client, "open_workout_v1", { p_calendar_workout_id: calendar })).id;
const kept = (page: Page) => expect.poll(() => page.evaluate(async () => !!navigator.serviceWorker.controller && !!await caches.match("/offline") && !!localStorage.getItem("or.workout.open")), { timeout: 20_000 }).toBe(true);
const stored = (session: string) => sql(`select string_agg(i.display_name||' '||s.ordinal||' '||coalesce(s.seconds::text,'-')||' '||coalesce(s.reps::text,'-')||' '||s.completed,'|' order by i.exercise_order,s.ordinal) from workout_sets s join workout_items i on i.id=s.item_id where s.session_id='${session}'`);

test("seconds, a range and three in a row are done, kept without a connection, and shown the next time", async ({ page, context }) => {
  test.setTimeout(150_000);
  const { coach, trainee, rel, assignment } = await ready();
  const first = await book(coach, assignment, 20), session = await open(trainee, first);
  await login(page, trainee);
  await page.goto(`/app/workout/${first}`);
  await expect(page.getByText("שלושה ברצף · מנוחה אחרי השלישי")).toBeVisible();
  const plank = page.getByLabel("שניות, סט 1 (מתוכנן 30)"), bridge = page.getByLabel("חזרות, סט 1 (מתוכנן 8–12)");
  await expect(plank).toHaveAttribute("placeholder", "30");
  await expect(bridge).toBeVisible();
  await auditState(page, "workout with seconds and a range"); await reflow(page, "workout with seconds and a range");
  // A set that was done as planned is written in seconds, and not in repetitions.
  await page.locator(".wk-done").first().click();
  await expect.poll(() => stored(session)).toContain("פלאנק 1 30 - true");
  await plank.fill("99999"); await plank.blur();
  await expect(page.getByText("מספר השניות לא נשמר")).toBeVisible();
  await expect(plank).toHaveValue("30");

  await kept(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("אין חיבור, והאימון נפתח מהמכשיר")).toBeVisible();
  const second = page.getByLabel("שניות, סט 2 (מתוכנן 30)");
  await second.fill("42"); await second.blur();
  await bridge.fill("11"); await bridge.blur();
  await page.reload();
  await expect(second).toHaveValue("42"); await expect(bridge).toHaveValue("11");
  expect(stored(session)).not.toContain("42");
  await context.setOffline(false);
  await expect.poll(() => stored(session), { timeout: 30_000 }).toContain("פלאנק 2 42 -");
  await expect.poll(() => stored(session)).toContain("גשר 1 - 11");
  const undone = page.locator('.wk-done[aria-pressed="false"]');
  for (let left = await undone.count(); left > 0; left--) { await undone.first().click(); await expect(undone).toHaveCount(left - 1); }
  await expect.poll(() => stored(session)).not.toContain("false");
  const revision = Number(sql(`select revision from workout_sessions where id='${session}'`));
  await rpc(trainee.client, "sync_workout_v1", { p_session_id: session, p_operation_id: randomUUID(), p_base_revision: revision, p_command: { type: "finish", outcome: "completed" } });
  await page.goto(`/app/workout/${first}`);
  await expect(page.locator("main")).toContainText("42 שניות");

  // The next time: what she did, beside what is planned.
  const again = await book(coach, assignment, 40);
  await open(trainee, again);
  await page.goto(`/app/workout/${again}`);
  await expect(page.locator("main")).toContainText("באימון הקודם");
  await expect(page.getByLabel("שניות, סט 2 (מתוכנן 30)")).toHaveAttribute("placeholder", "42");

  await context.clearCookies();
  await login(page, coach);
  await page.goto(`/coach/clients/${rel}?tab=training&workout=${first}`);
  await expect(page.locator("#record")).toContainText("42 שנ׳");
  await expect(page.locator("#record")).toContainText("8–12");
});

test("a workout done without a connection reaches the server after the coach replaced the program", async ({ page, context }) => {
  test.setTimeout(150_000);
  const { coach, trainee, rel, ids, assignment } = await ready();
  const today = await book(coach, assignment, 20), later = await book(coach, assignment, 45), session = await open(trainee, today);
  await login(page, trainee);
  await page.goto(`/app/workout/${today}`);
  await kept(page);
  await context.setOffline(true);
  const plank = page.getByLabel("שניות, סט 1 (מתוכנן 30)");
  await plank.fill("55"); await plank.blur();
  await page.locator(".wk-done").first().click();
  const next = await sendTo(coach, rel, plan(ids, { seconds: 90, rest_seconds: 0 }), [assignment]);
  expect(next).not.toBe(assignment);
  expect(stored(session)).not.toContain("55");
  await context.setOffline(false);
  await expect.poll(() => stored(session), { timeout: 30_000 }).toContain("פלאנק 1 55 - true");
  // The running workout is still the one she started, and the next one is the new one.
  await page.reload();
  await expect(plank).toHaveValue("55");
  expect(sql(`select assignment_id from calendar_workouts where id='${today}'`)).toBe(assignment);
  expect(sql(`select assignment_id from calendar_workouts where id='${later}'`)).toBe(next);
  const revision = Number(sql(`select revision from workout_sessions where id='${session}'`));
  await rpc(trainee.client, "sync_workout_v1", { p_session_id: session, p_operation_id: randomUUID(), p_base_revision: revision, p_command: { type: "finish", outcome: "partial" } });
  await open(trainee, later);
  await page.goto(`/app/workout/${later}`);
  await expect(page.getByLabel("שניות, סט 1 (מתוכנן 90)")).toHaveAttribute("placeholder", "55");
});
