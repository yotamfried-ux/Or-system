import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { coachAndTrainee, laterTodayIso, login, rpc, sql, TZ, workoutToday } from "./fixtures";

// Numeric oracle (contract §3 data integrity). Expected values are written by hand from the
// fixture definition below, not computed by the app code:
//   3 workouts scheduled for this trainee later today (same local week),
//   W1 completed (4/4 sets), W2 partial (1/4 sets), W3 untouched.
//   => week "1/3" on trainee home and in the coach client list; W2 counted as partial, not done.
//   Per-day (I2): today = 3 planned, 1 done, 1 partial; the other 6 days of the week have no workouts
//   (fresh coach and trainee). Today's client-row mark is "partial"; the dashboard's today row reads
//   "3 אימונים · 1 בוצע · 1 חלקי" with segments done/partial/open, and the week header "1 בוצעו · 1 חלקי · 3 מתוכננים".
test("weekly adherence numbers agree across DB, trainee home, coach list, after reload", async ({ page, browser }) => {
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  const w1 = await workoutToday(coach, relationshipId);
  const extra = async (offsetMin: number) => {
    const id = randomUUID();
    await rpc(coach.client, "schedule_workout_v1", { p_id: id, p_assignment_id: w1.assignmentId, p_workout_key: "A", p_scheduled_at: laterTodayIso(offsetMin), p_time_zone: TZ });
    return id;
  };
  const w2 = await extra(40), w3 = await extra(50);
  // Guard the oracle's premise: all three on today's local date (hence the same local week).
  expect(sql(`select count(distinct (scheduled_at at time zone '${TZ}')::date) || ':' || bool_and((scheduled_at at time zone '${TZ}')::date = (now() at time zone '${TZ}')::date) from calendar_workouts where id in ('${w1.calendarId}','${w2}','${w3}')`)).toBe("1:true");
  // drive W1 and W2 through the real API as the trainee
  async function log(calendarId: string, sets: number, outcome: "completed" | "partial") {
    const s = await rpc<{ id: string; revision: number }>(trainee.client, "open_workout_v1", { p_calendar_workout_id: calendarId });
    const { data: rows } = await trainee.client.from("workout_sets").select("item_id, ordinal").eq("session_id", s.id).order("item_id").order("ordinal");
    let rev = Number(s.revision);
    for (const r of (rows ?? []).slice(0, sets)) rev = (await rpc<{ revision: number }>(trainee.client, "sync_workout_v1", { p_session_id: s.id, p_operation_id: randomUUID(), p_base_revision: rev, p_command: { type: "set", item_id: r.item_id, ordinal: r.ordinal, completed: true, weight_kg: 20, reps: 8 } })).revision;
    await rpc(trainee.client, "sync_workout_v1", { p_session_id: s.id, p_operation_id: randomUUID(), p_base_revision: rev, p_command: { type: "finish", outcome } });
  }
  await log(w1.calendarId, 4, "completed");
  await log(w2, 1, "partial");

  // 1. DB
  const states = sql(`select string_agg(state, ',' order by state) from calendar_workouts where id in ('${w1.calendarId}','${w2}','${w3}')`);
  expect(states).toBe("completed,partial,planned");
  expect(sql(`select count(*) from workout_sets ws join workout_sessions s on s.id=ws.session_id where s.calendar_workout_id='${w2}' and ws.completed`)).toBe("1");

  // 2–4. trainee UI, then after reload
  await login(page, trainee);
  // Same expected numbers in every review variant; only the markup differs.
  const V0 = process.env.OR_V || "i2"; const V = V0 === "a" ? "b" : V0; // H-A reuses the H-B week instruments
  const weekTotal = V === "b" ? ".vb-dial__center" : V === "c" ? ".vc-week__sum" : ".ring__label";
  const weekDays = V === "b" ? ".vb-weektext" : V === "c" ? ".vc-weektext" : ".horizon";
  await expect(page.locator(weekTotal).first()).toContainText("1/3");
  await expect(page.locator(weekDays)).toContainText("חלקי");
  await page.reload();
  await expect(page.locator(weekTotal).first()).toContainText("1/3");

  // 5–6. coach list (new session, other role) shows the same numbers for this trainee only
  const variantState = process.env.OR_V ? { cookies: [{ name: "or_v", value: process.env.OR_V, domain: "127.0.0.1", path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" as const }], origins: [] } : undefined;
  const coachPage = await (await browser.newContext({ locale: "he-IL", timezoneId: TZ, storageState: variantState })).newPage();
  await login(coachPage, coach);
  await coachPage.goto("/coach/clients");
  const row = coachPage.getByRole("row", { name: new RegExp(trainee.name) });
  await expect(row).toContainText("1/3");
  const marks = row.locator(".cl-week__days li");
  await expect(marks).toHaveCount(7);
  await expect(row.locator(".cl-week__days li.is-today")).toHaveClass(/is-partial/);
  await expect(row.locator(".cl-week__days li.is-rest")).toHaveCount(6);

  // 5b. coach dashboard week (same fixture; this coach has no other trainees)
  await coachPage.goto("/coach");
  const week = coachPage.locator("#week");
  if (V === "b") {
    await expect(coachPage.locator(".vb-strip")).toContainText("1/3 אימונים בוצעו השבוע · 1 חלקי");
    await expect(week.locator(".vb-chart svg")).toHaveAttribute("aria-label", new RegExp(`${"[^;]*"}: 3 מתוכננים, 1 בוצעו, 1 חלקי`));
    await expect(week.locator(".vb-heat tbody tr")).toHaveCount(1);
    await expect(week.locator(".vb-heat tbody tr td.is-today")).toContainText("חלקי");
    await expect(week.locator(".vb-heat tbody tr")).toContainText("1/3");
  } else if (V === "c") {
    await expect(week.locator(".vc-band__n")).toHaveText("1/3");
    await expect(week.locator(".vc-days li.is-today")).toContainText("3 אימונים · 1 בוצע · 1 חלקי");
    await expect(week.locator(".vc-days li")).toHaveCount(7);
    await expect(week.locator(".vc-days li", { hasText: "אין אימונים" })).toHaveCount(6);
  } else {
    await expect(week.locator(".panel-title .meta")).toHaveText("1 בוצעו · 1 חלקי · 3 מתוכננים");
    const today = week.locator("li.is-today");
    await expect(today.locator(".ct-week__txt")).toHaveText("3 אימונים · 1 בוצע · 1 חלקי");
    await expect(today.locator(".ct-week__bar i.is-done")).toHaveCount(1);
    await expect(today.locator(".ct-week__bar i.is-partial")).toHaveCount(1);
    await expect(today.locator(".ct-week__bar i")).toHaveCount(3);
    await expect(week.locator("li.is-rest")).toHaveCount(6);
  }

  // 7. cross-role: the trainee cannot read another relationship's calendar
  const other = await coachAndTrainee();
  const { data: leak } = await trainee.client.from("calendar_workouts").select("id").eq("relationship_id", other.relationshipId);
  expect(leak ?? []).toHaveLength(0);
});
