import { randomUUID } from "node:crypto";
import { expect, test } from "./test";
import { coachAndTrainee, laterTodayIso, login, rpc, sql, TZ, workoutToday, type Account } from "./fixtures";
import { auditState, reflow } from "../accessibility/check";
import { addDaysIso, localDate } from "../../src/lib/dates";
import { askPublish, publish, unfold } from "./coach-ui";

// The coach's side of training: what was done, versions, the calendar and group workouts.
type Setup = Awaited<ReturnType<typeof workoutToday>>;
const recipe = (s: Setup, keys: string[]) => keys.map((key) => ({ key, name: `אימון בדיקה ${key}`, classification: "full_body",
  groups: [{ type: "regular", exercises: [{ exercise_id: s.exercises[0], sets: [{ reps: 8, rest_seconds: 90 }] }] }] }));
const at = (days: number, time = "10:00") => sql(`select to_char(timezone('${TZ}',(or_private.today()+${days})+time '${time}') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')`);
const day = (days: number) => addDaysIso(localDate(new Date()), days);
const book = async (coach: Account, assignment: string, key: string, when: string) => {
  const id = randomUUID();
  await rpc(coach.client, "schedule_workout_v1", { p_id: id, p_assignment_id: assignment, p_workout_key: key, p_scheduled_at: when, p_time_zone: TZ });
  return id;
};
/** Opens the workout as the trainee, records every set and finishes. */
async function perform(trainee: Account, calendarId: string, weight: number, reps: number, sets?: number) {
  const session = await rpc<{ id: string }>(trainee.client, "open_workout_v1", { p_calendar_workout_id: calendarId });
  const id = session.id ?? (session as unknown as { id: string }[])[0].id;
  const rows = sql(`select s.item_id||','||s.ordinal from workout_sets s join workout_items i on i.id=s.item_id where s.session_id='${id}' order by i.group_order,i.exercise_order,s.ordinal`).split("\n");
  sql(`update workout_sets s set weight_kg=${weight},reps=${reps},completed=true from (values ${rows.slice(0, sets ?? rows.length).map((r) => `('${r.split(",")[0]}'::uuid,${r.split(",")[1]})`).join(",")}) v(item,n) where s.session_id='${id}' and s.item_id=v.item and s.ordinal=v.n`);
  const revision = Number(sql(`select revision from workout_sessions where id='${id}'`));
  await rpc(trainee.client, "sync_workout_v1", { p_session_id: id, p_operation_id: randomUUID(), p_base_revision: revision, p_command: { type: "finish", outcome: sets ? "partial" : "completed" } });
  return id;
}

test("the coach reads what was planned, what was done and the time before, from today, the calendar and the client", async ({ page }) => {
  test.setTimeout(120000);
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  const s = await workoutToday(coach, relationshipId);
  await perform(trainee, s.calendarId, 40, 8);
  const second = await book(coach, s.assignmentId, "A", laterTodayIso(50));
  await perform(trainee, second, 42.5, 7, 3);
  await rpc(trainee.client, "report_pain_v1", { p_relationship_id: relationshipId, p_calendar_workout_id: second, p_notes: "כאב קל בברך", p_operation_id: randomUUID() });
  await login(page, coach);

  await page.goto("/coach");
  await expect(page.locator("#agenda li", { hasText: "בוצע חלקית" })).toHaveCount(1);
  await page.locator("#agenda li", { hasText: "בוצע חלקית" }).getByRole("link").click();
  const record = page.locator("#record");
  await expect(record).toBeVisible();
  await expect(record).toContainText("3 מתוך 4 סטים");
  await expect(record).toContainText("כאב קל בברך");
  const squat = record.locator(".wr-item").first(), first = squat.locator("tbody tr").first();
  await expect(first).toContainText("8 חזרות");
  await expect(first).toContainText("42.5 ק״ג × 7");
  await expect(first).toContainText("40 ק״ג × 8");
  await expect(record.locator(".wr-item").nth(1).locator("tbody tr").nth(1)).toContainText("לא בוצע");
  await auditState(page, "coach workout record");
  await reflow(page, "coach workout record");
  await page.screenshot({ path: test.info().outputPath("record.png"), fullPage: true });

  await page.goto("/coach/calendar");
  await page.locator("[data-entry].is-partial:visible").click();
  await page.getByRole("dialog").getByRole("link", { name: /מה בוצע/ }).click();
  await expect(record).toContainText("42.5");
  await record.getByRole("link", { name: "סגירה" }).click();
  await expect(record).toHaveCount(0);
  // Both were done before their hour, and both are history.
  const history = page.getByRole("region", { name: "היסטוריה" });
  await expect(history.getByRole("link", { name: /מה בוצע/ })).toHaveCount(2);
  await history.getByRole("link", { name: /מה בוצע/ }).last().click();
  await expect(record).toContainText("כל הסטים בוצעו");
});

test("another coach cannot read the workout, by address or from the database", async ({ page }) => {
  const mine = await coachAndTrainee(), other = await coachAndTrainee();
  const s = await workoutToday(mine.coach, mine.relationshipId);
  await perform(mine.trainee, s.calendarId, 40, 8);
  const { data } = await other.coach.client.from("workout_sets").select("reps");
  expect(data).toEqual([]);
  await login(page, other.coach);
  await page.goto(`/coach/clients/${other.relationshipId}?tab=training&workout=${s.calendarId}`);
  await expect(page.getByText("האימון לא נמצא אצל המתאמנת הזו.")).toBeVisible();
  await page.goto(`/coach/clients/${mine.relationshipId}?tab=training&workout=${s.calendarId}`);
  await expect(page.locator("#record")).toHaveCount(0);
  await expect(page.getByText("סקוואט בדיקה")).toHaveCount(0);
});

test("a new version replaces the old one after the coach confirms, and names what has no match", async ({ page }) => {
  test.setTimeout(120000);
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  const s = await workoutToday(coach, relationshipId);
  await perform(trainee, s.calendarId, 40, 8);
  await rpc(coach.client, "publish_program_v1", { p_id: s.programId, p_name: "תוכנית בדיקה", p_expected_version: 1, p_workouts: recipe(s, ["A", "B"]) });
  await login(page, coach);
  await page.goto(`/coach/programs/${s.programId}`);
  const manage = page.getByRole("region", { name: "שיוך וגרסאות" });
  await expect(manage).toContainText("יש גרסה חדשה יותר");
  await page.screenshot({ path: test.info().outputPath("manage.png"), fullPage: true });
  await manage.getByRole("button", { name: "עדכון לגרסה 2" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "החלפה לגרסה 2" }).click();
  await expect(page.getByRole("dialog").getByRole("status")).toContainText("שויכה");
  const current = sql(`select id from program_assignments where relationship_id='${relationshipId}' and ended_at is null`);
  expect(current).toMatch(/^[0-9a-f-]{36}$/);
  expect(sql(`select assignment_id from calendar_workouts where id='${s.calendarId}'`)).toBe(s.assignmentId);
  await page.getByRole("dialog").getByRole("button", { name: "סגירה" }).click();
  await expect(manage).not.toContainText("יש גרסה חדשה יותר");

  // Version 3 drops B.
  const a = await book(coach, current, "A", at(3)), b = await book(coach, current, "B", at(4));
  await rpc(coach.client, "publish_program_v1", { p_id: s.programId, p_name: "תוכנית בדיקה", p_expected_version: 2, p_workouts: recipe(s, ["A"]) });
  await page.goto(`/coach/clients/${relationshipId}?tab=training`);
  await page.getByRole("button", { name: "שיוך תוכנית" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "שיוך", exact: true }).click(); // nothing chosen yet
  await expect(dialog.getByLabel("תוכנית", { exact: true })).toBeFocused();
  await dialog.getByLabel("תוכנית", { exact: true }).selectOption(s.programId);
  await expect(dialog).toContainText("גרסה 3 תחליף את גרסה 2");
  await expect(dialog.locator(".as-dates li")).toHaveCount(1);
  await expect(dialog.locator(".as-dates")).toContainText("אימון בדיקה B");
  await page.screenshot({ path: test.info().outputPath("replace.png") });
  await auditState(page, "replace a program version");
  await reflow(page, "replace a program version");
  expect(sql(`select count(*) from program_assignments where relationship_id='${relationshipId}' and ended_at is null and program_version=2`)).toBe("1");
  await dialog.getByRole("button", { name: "החלפה לגרסה 3" }).click();
  await expect(dialog.getByRole("status")).toContainText("אימון בדיקה B");
  expect(sql(`select string_agg(p.program_version||c.state,',' order by c.scheduled_at) from calendar_workouts c join program_assignments p on p.id=c.assignment_id where c.id in ('${a}','${b}')`)).toBe("3planned,2planned");

  // Ending asks first and names what it cancels.
  await dialog.getByRole("button", { name: "סגירה" }).click();
  await expect(page.getByRole("region", { name: "תוכנית משויכת" })).toContainText("גרסה 3");
  await page.getByRole("button", { name: /^סיום/ }).click();
  await expect(dialog.locator(".as-dates li")).toHaveCount(2);
  await dialog.getByRole("button", { name: "להשאיר" }).click();
  expect(sql(`select count(*) from program_assignments where relationship_id='${relationshipId}' and ended_at is null`)).toBe("1");
  await page.getByRole("button", { name: /^סיום/ }).click();
  await dialog.getByRole("button", { name: "סיום התוכנית" }).click();
  await expect(page.getByText("אין תוכנית משויכת.")).toBeVisible();
  expect(sql(`select state from calendar_workouts where id='${s.calendarId}'`)).toBe("completed");
  expect(sql(`select count(*) from calendar_workouts where id in ('${a}','${b}') and state='cancelled'`)).toBe("2");
});

test("publishing for a trainee who has an earlier version asks before replacing it", async ({ page }) => {
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  const s = await workoutToday(coach, relationshipId);
  await login(page, coach);
  await page.goto(`/coach/programs/${s.programId}`);
  await publish(page, 2, { label: `לשייך ל${trainee.name}` });
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("גרסה 2 תחליף את גרסה 1");
  await dialog.getByRole("button", { name: "חזרה לעריכה" }).click();
  expect(sql(`select latest_version from programs where id='${s.programId}'`)).toBe("1");
  await publish(page, 2);
  await dialog.getByRole("button", { name: "פרסום והחלפה" }).click();
  await expect(page.getByRole("status").filter({ hasText: "גרסה 2 פורסמה" })).toContainText("אימון אחד עבר לגרסה החדשה");
  expect(sql(`select string_agg(program_version::text,',') from program_assignments where relationship_id='${relationshipId}' and ended_at is null`)).toBe("2");
});

test("a program is archived and restored, and an earlier version is read-only", async ({ page }) => {
  const { coach, relationshipId } = await coachAndTrainee();
  const s = await workoutToday(coach, relationshipId);
  await rpc(coach.client, "publish_program_v1", { p_id: s.programId, p_name: "תוכנית בדיקה", p_expected_version: 1, p_workouts: recipe(s, ["A"]) });
  await login(page, coach);
  await page.goto(`/coach/programs/${s.programId}`);
  await unfold(page, "שיוך, גרסאות");
  await page.getByText("גרסאות קודמות").click();
  await page.getByRole("link", { name: /^צפייה/ }).click();
  await expect(page.getByText("לצפייה בלבד")).toBeVisible();
  await expect(page.getByText("חתירה בדיקה")).toBeVisible(); // only version 1 has it
  await expect(page.locator("main input, main textarea")).toHaveCount(0);
  await auditState(page, "earlier program version");
  await reflow(page, "earlier program version");
  await page.screenshot({ path: test.info().outputPath("version.png"), fullPage: true });

  await page.goto(`/coach/programs/${s.programId}`);
  await unfold(page, "שיוך, גרסאות");
  await page.getByRole("button", { name: /^העברה לארכיון/ }).click();
  await expect(page.getByText("התוכנית בארכיון.")).toBeVisible();
  await page.goto("/coach/programs");
  await expect(page.getByRole("link", { name: "תוכנית בדיקה" })).toHaveCount(0);
  await page.getByRole("link", { name: "תוכניות בארכיון" }).click();
  await expect(page.getByRole("heading", { name: "ארכיון התוכניות" })).toBeVisible();
  await page.getByRole("button", { name: /^החזרה מהארכיון/ }).click();
  await expect(page.getByText("אין תוכניות בארכיון.")).toBeVisible();
  await page.goto("/coach/programs");
  await expect(page.getByText("תוכנית בדיקה").first()).toBeVisible();
});

test("the calendar warns about a double booking, and a weekly series moves and cancels together", async ({ page }) => {
  test.setTimeout(120000);
  const { coach, relationshipId } = await coachAndTrainee();
  const s = await workoutToday(coach, relationshipId);
  await login(page, coach);
  const form = page.getByRole("form", { name: "אימון חדש" }), dialog = page.getByRole("dialog");
  const fill = async (time: string, weeks: string) => {
    await page.goto(`/coach/calendar?view=day&w=${day(7)}&new=1&d=${day(7)}&rel=${relationshipId}`);
    await form.getByRole("radio", { name: "עם אור" }).check();
    await form.getByLabel("שעה").selectOption(time); await form.getByLabel("חזרה").selectOption(weeks);
    await form.getByRole("button", { name: "קביעת האימון" }).click();
  };
  await fill("10:00", "4");
  await expect(page.locator(".undo-bar")).toContainText("נקבעו 4 אימונים");
  const count = () => sql(`select count(*) from calendar_workouts where relationship_id='${relationshipId}' and state='planned' and id<>'${s.calendarId}'`);
  await fill("10:00", "1");
  await expect(form.getByRole("alert")).toContainText("כבר יש לה אימון");
  expect(count()).toBe("4");
  await form.getByRole("button", { name: "לקבוע בכל זאת" }).click();
  await expect(dialog).toHaveCount(0);
  expect(count()).toBe("5");

  await page.goto(`/coach/calendar?view=day&w=${day(14)}`);
  const item = page.locator("[data-entry]");
  await item.click();
  await dialog.getByRole("button", { name: "הזזה או שינוי" }).click();
  await dialog.getByRole("radio", { name: "האימון הזה והבאים" }).check();
  await dialog.getByLabel("שעה").selectOption("12:30");
  await page.screenshot({ path: test.info().outputPath("series.png") });
  await auditState(page, "change a weekly series");
  await reflow(page, "change a weekly series");
  await dialog.getByRole("button", { name: "שמירה" }).click();
  await expect(dialog).toHaveCount(0);
  const times = () => sql(`select string_agg(to_char(timezone('${TZ}',scheduled_at),'HH24:MI')||left(state,1),',' order by scheduled_at) from calendar_workouts where series_id is not null and relationship_id='${relationshipId}'`);
  expect(times()).toBe("10:00p,12:30p,12:30p,12:30p");

  await item.click();
  await dialog.getByRole("button", { name: "ביטול האימון" }).click();
  await dialog.getByRole("radio", { name: "האימון הזה והבאים" }).check();
  await dialog.getByRole("button", { name: "להשאיר" }).click();
  expect(times()).toBe("10:00p,12:30p,12:30p,12:30p");
  await dialog.getByRole("button", { name: "ביטול האימון" }).click();
  await dialog.getByRole("button", { name: "ביטול האימונים" }).click();
  await expect(dialog).toHaveCount(0);
  expect(times()).toBe("10:00p,12:30c,12:30c,12:30c");
  await page.locator(".undo-bar").getByRole("button", { name: "ביטול", exact: true }).click();
  await expect(item).toHaveCount(1);
  expect(times()).toBe("10:00p,12:30p,12:30p,12:30p");
});

test("a trainee without a program is named with the way to give her one", async ({ page }) => {
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  await login(page, coach);
  await page.goto("/coach/calendar?new=1");
  const form = page.getByRole("form", { name: "אימון חדש" });
  await form.getByRole("radio", { name: trainee.name }).click();
  await expect(form).toContainText("אין תוכנית פעילה");
  await expect(form.getByRole("link", { name: "לשיוך תוכנית" })).toHaveAttribute("href", `/coach/clients/${relationshipId}?tab=training`);
  await workoutToday(coach, relationshipId);
  await page.goto(`/coach/calendar?new=1&rel=${relationshipId}`);
  await expect(form.getByLabel("אימון", { exact: true })).toBeVisible();
  // The hour that summer time skips stands before the hours of the list.
  await expect(form.getByLabel("שעה").locator("option", { hasText: "02:30" })).toHaveCount(0);
});

test("a group workout is created, filled, moved, thinned and cancelled, and opens from today", async ({ page }) => {
  test.setTimeout(150000);
  const { coach, trainee, relationshipId } = await coachAndTrainee({ tier: "group" });
  if (sql(`select count(*) from memberships where relationship_id='${relationshipId}' and status='active' and tier='group'`) === "0")
    sql(`insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months) values('${relationshipId}','group',or_private.today()-1,or_private.today()+80,3)`);
  const s = await workoutToday(coach, relationshipId);
  await login(page, coach);
  await page.goto(`/coach/calendar?view=day&w=${day(7)}`);
  await page.getByRole("button", { name: "אימון חדש" }).click();
  const panel = page.getByRole("dialog"), dialog = panel, item = page.locator("[data-entry]");
  await dialog.getByRole("radio", { name: "לקבוצה" }).check();
  await dialog.getByRole("button", { name: "קביעת האימון" }).click();
  await expect(dialog.getByLabel("שם הקבוצה")).toBeFocused();
  await dialog.getByLabel("שם הקבוצה").fill("קבוצת בוקר");
  await dialog.getByLabel("תאריך").fill(day(7));
  await dialog.getByLabel("שעה").selectOption("09:00");
  await dialog.getByRole("button", { name: "קביעת האימון" }).click();
  await expect(panel).toHaveCount(0);
  await item.click();
  await expect(panel).toContainText("קבוצת בוקר");
  await expect(panel).toContainText("משתתפות: 0");
  await panel.getByLabel("הוספת משתתפת").selectOption({ index: 1 });
  await panel.getByRole("button", { name: "הוספה" }).click();
  await expect(panel).toContainText("משתתפות: 1");
  await expect(panel.locator(".cal-members")).toContainText(trainee.name);
  // One card for the group, and no second card for her own copy of it.
  await expect(item).toHaveCount(1);
  await expect(item).toContainText("משתתפת אחת");
  await auditState(page, "group workout");
  await reflow(page, "group workout");
  await page.screenshot({ path: test.info().outputPath("group.png"), fullPage: true });

  await panel.getByRole("button", { name: "הזזה או שינוי" }).click();
  await dialog.getByLabel("שעה").selectOption("09:30");
  await dialog.getByRole("button", { name: "שמירה" }).click();
  await expect(panel).toHaveCount(0);
  await item.click();
  await expect(panel).toContainText("09:30");
  const own = () => sql(`select string_agg(to_char(timezone('${TZ}',scheduled_at),'HH24:MI')||' '||state,',' order by state) from calendar_workouts where relationship_id='${relationshipId}' and id<>'${s.calendarId}'`);
  expect(own()).toBe("09:30 planned");

  await panel.getByRole("button", { name: /^הסרה/ }).click();
  await expect(panel).toContainText("משתתפות: 0");
  expect(own()).toBe("09:30 cancelled");
  await panel.getByLabel("הוספת משתתפת").selectOption({ index: 1 });
  await panel.getByRole("button", { name: "הוספה" }).click();
  await expect(panel).toContainText("משתתפות: 1");
  await panel.getByRole("button", { name: "ביטול האימון" }).click();
  await dialog.getByRole("button", { name: "כן, לבטל" }).click();
  await expect(panel).toHaveCount(0);
  await expect(item).toHaveCount(0);
  expect(own()).toBe("09:30 cancelled,09:30 cancelled");

  // Today: one row for the group, which leads to its participants and to what they did.
  const today = randomUUID();
  await rpc(coach.client, "create_group_session_v1", { p_id: today, p_label: "קבוצת היום", p_scheduled_at: laterTodayIso(45), p_time_zone: TZ });
  await rpc(coach.client, "enroll_group_session_v1", { p_group_session_id: today, p_assignment_id: s.assignmentId, p_workout_key: "A", p_request_id: randomUUID() });
  await perform(trainee, sql(`select calendar_workout_id from group_session_participants where group_session_id='${today}'`), 30, 10);
  await page.goto("/coach");
  await expect(page.locator("#agenda li")).toHaveCount(2); // her own workout and the group
  await page.getByRole("link", { name: "קבוצת היום" }).click();
  await expect(panel).toContainText("קבוצת היום");
  await expect(panel.getByRole("button", { name: "ביטול האימון" })).toHaveCount(0); // already started
  await panel.getByRole("link", { name: /מה בוצע/ }).click();
  await expect(page.locator("#record")).toContainText("אימון קבוצתי: קבוצת היום");
});

test("a lost connection leaves the open window with a message, and it opens again with the current hour", async ({ page }) => {
  const { coach, relationshipId } = await coachAndTrainee();
  const s = await workoutToday(coach, relationshipId);
  const id = await book(coach, s.assignmentId, "A", at(7));
  await login(page, coach);
  await page.goto(`/coach/calendar?view=day&w=${day(7)}`);
  const dialog = page.getByRole("dialog"), item = page.locator("[data-entry]");
  const offline = async (press: () => Promise<void>) => {
    await page.context().setOffline(true);
    await press();
    await expect(dialog.getByRole("alert").last()).toBeVisible();
    await page.context().setOffline(false);
  };
  await item.click();
  await offline(() => dialog.getByRole("button", { name: "ביטול האימון" }).click());
  await dialog.getByRole("button", { name: "הזזה או שינוי" }).click();
  await dialog.getByLabel("שעה").selectOption("15:00");
  await offline(() => dialog.getByRole("button", { name: "שמירה" }).click());
  await expect(dialog.getByLabel("שעה")).toHaveValue("15:00");
  expect(sql(`select state||revision from calendar_workouts where id='${id}'`)).toBe("planned0");
  await dialog.getByRole("button", { name: "סגירה" }).click();
  await item.click();
  await dialog.getByRole("button", { name: "הזזה או שינוי" }).click();
  await expect(dialog.getByLabel("שעה")).toHaveValue("10:00"); // what is booked, not what was typed before
  await dialog.getByRole("button", { name: "סגירה" }).click();

  await page.getByRole("button", { name: "אימון חדש" }).click();
  await dialog.getByRole("radio", { name: "לקבוצה" }).check();
  await dialog.getByLabel("שם הקבוצה").fill("קבוצת ערב");
  await dialog.getByLabel("שעה").selectOption("18:00");
  await offline(() => dialog.getByRole("button", { name: "קביעת האימון" }).click());
  await expect(dialog.getByLabel("שם הקבוצה")).toHaveValue("קבוצת ערב");
  expect(sql(`select count(*) from group_sessions where coach_id='${coach.id}'`)).toBe("0");
});

test("letters in a number field and a lost connection while copying never break the program screen", async ({ page }) => {
  const { coach, relationshipId } = await coachAndTrainee();
  const s = await workoutToday(coach, relationshipId);
  await login(page, coach);
  await page.goto(`/coach/programs/${s.programId}`);
  await page.locator(".pb-ex__h button").first().click();
  const reps = page.getByRole("textbox", { name: /חזרות/ }).first();
  await reps.fill("");
  await reps.pressSequentially("אבx");
  await expect(reps).toHaveAttribute("aria-invalid", "true");
  await askPublish(page);
  await expect(page.locator("#pb-status").getByRole("alert")).toContainText("לתקן את הנקודות שמסומנות");
  await expect(page.locator("main")).toContainText(/חזרות: מספר/);
  expect(sql(`select latest_version from programs where id='${s.programId}'`)).toBe("1");
  await expect(page.getByText("NaN")).toHaveCount(0);
  await page.goto("/coach/programs");
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "שכפול כתבנית" }).click();
  await expect(page.locator("main").getByRole("alert")).toBeVisible();
  await page.context().setOffline(false);
  expect(sql(`select count(*) from programs where coach_id='${coach.id}'`)).toBe("1");
});
