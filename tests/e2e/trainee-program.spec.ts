import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "./test";
import { coachAndTrainee, login, rpc, sql, TZ, workoutToday, type Account } from "./fixtures";
import { auditState, reflow } from "../accessibility/check";
import { addDaysIso, localDate, weekRange } from "../../src/lib/dates";

// The trainee's program: the week with its sun, the workouts, the history, and the end of a workout.
const day = (n: number) => addDaysIso(localDate(new Date()), n);
const skipTour = (rel: string) => sql(`insert into trainee_preferences(relationship_id,welcome_seen,tour_seen) values('${rel}',true,true) on conflict(relationship_id) do update set welcome_seen=true,tour_seen=true`);
/** Another workout of the same program, written straight into the calendar. */
const booked = (rel: string, assignment: string | null, on: string, state = "planned", more = "") => {
  const id = randomUUID();
  sql(`set session_replication_role=replica; insert into calendar_workouts(id,relationship_id,assignment_id,workout_key,scheduled_at,time_zone,kind,state,duration_minutes${more && ",missed_at"})
    values('${id}','${rel}',${assignment ? `'${assignment}','A'` : "null,null"},timezone('${TZ}',date '${on}'+time '10:00'),'${TZ}','coach','${state}',60${more && "," + more})`);
  return id;
};
/** Does a workout through the same commands as the screen, and dates it back. */
async function trained(trainee: Account, calendarId: string, weight: number, ago: number) {
  const s = await rpc<{ id: string; revision: number }>(trainee.client, "open_workout_v1", { p_calendar_workout_id: calendarId });
  const { data } = await trainee.client.from("workout_sets").select("item_id, ordinal").eq("session_id", s.id).order("item_id").order("ordinal");
  let rev = Number(s.revision);
  const send = async (p_command: object) => { rev = (await rpc<{ revision: number }>(trainee.client, "sync_workout_v1", { p_session_id: s.id, p_operation_id: randomUUID(), p_base_revision: rev, p_command })).revision; };
  for (const x of data ?? []) await send({ type: "set", item_id: x.item_id, ordinal: x.ordinal, completed: true, weight_kg: weight, reps: 8 });
  await send({ type: "finish", outcome: "completed" });
  sql(`set session_replication_role=replica; update workout_sessions set started_at=now()-interval '${ago} days 1 hour',finished_at=now()-interval '${ago} days' where id='${s.id}';
    update calendar_workouts set scheduled_at=now()-interval '${ago} days' where id='${calendarId}'`);
}
const mark = async (page: Page, count: number) => {
  for (let i = 0; i < count; i++) await page.getByRole("button", { name: /בוצע\?/ }).first().click();
};

test("old calendar addresses arrive at the program, also at a page of a list", async ({ page }) => {
  const { trainee, relationshipId } = await coachAndTrainee(); skipTour(relationshipId);
  await page.goto("/app/calendar");
  await expect(page).toHaveURL(/\/login/);
  await login(page, trainee);
  await page.goto("/app/calendar"); await expect(page).toHaveURL(/\/app\/program$/);
  await expect(page.getByRole("navigation", { name: "ניווט ראשי" }).filter({ visible: true }).getByRole("link", { name: "התוכנית" })).toHaveAttribute("aria-current", "page");
  await page.goto("/app/calendar?upcoming=1&history=2#history"); await expect(page).toHaveURL(/part=history&history=2#history$/);
  await page.goto("/app/calendar?upcoming=3&history=1#upcoming"); await expect(page).toHaveURL(/program\?upcoming=3#upcoming$/);
  await page.goto("/app/calendar?upcoming=x&history=-1"); await expect(page).toHaveURL(/\/app\/program$/);
  await page.goto("/app/program?part=workouts"); await expect(page.locator("main")).toContainText("עוד אין כאן תוכנית");
  await page.goto("/app/program?part=nothing&week=2026-99-99&upcoming=0"); await expect(page.getByRole("heading", { name: "השבוע", exact: true })).toBeVisible();
});

test("the sun counts what was done, and never what was not up to the trainee", async ({ page }) => {
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee(); skipTour(rel);
  const w = await workoutToday(coach, rel), days = weekRange().days;
  const other = days.find((d) => d !== localDate(new Date()))!;
  sql(`set session_replication_role=replica; update calendar_workouts set state='completed' where id='${w.calendarId}'`);
  booked(rel, w.assignmentId, other); booked(rel, w.assignmentId, other, "cancelled"); booked(rel, null, other, "planned", "now()");
  await login(page, trainee);
  const sun = page.locator(".wsun figcaption");
  await expect(sun).toContainText("1 מתוך 2 אימונים הושלמו");
  await page.goto("/app/program"); await expect(sun).toContainText("1 מתוך 2 אימונים הושלמו");
  await expect(page.locator(".path")).toContainText("בוטל"); await expect(page.locator(".path")).toContainText("לא התקיים");
  // The same day inside a freeze is no longer counted.
  const m = randomUUID();
  sql(`set session_replication_role=replica; insert into memberships(id,relationship_id,tier,starts_on,ends_on,initial_months,status) values('${m}','${rel}','basic',or_private.today()-40,or_private.today()+60,3,'active');
    insert into membership_freezes(id,membership_id,starts_on,ends_on) values(gen_random_uuid(),'${m}','${other}','${addDaysIso(other, 1)}')`);
  await page.reload(); await expect(sun).toContainText("האימון של השבוע הושלם");
  await page.goto("/app"); await expect(sun).toContainText("האימון של השבוע הושלם");
});

test("the week, the workouts and the history are read without a mouse and at every width", async ({ page }, info) => {
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee(); skipTour(rel);
  const w = await workoutToday(coach, rel), earlier = booked(rel, w.assignmentId, day(0));
  await trained(trainee, earlier, 40, 9);
  booked(rel, null, day(7));
  await login(page, trainee); await page.goto("/app/program"); await page.waitForLoadState("networkidle");
  await expect(page.locator(".path .is-now").getByRole("button", { name: "התחלת אימון" })).toBeVisible();
  await expect(page.getByRole("region", { name: "בהמשך" })).toContainText("אימון פרונטלי");
  await expect(page.getByRole("region", { name: "בהמשך" }).getByRole("link")).toHaveCount(0);
  await auditState(page, "/app/program"); await reflow(page, "/app/program");
  for (const width of [320, 390, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `sideways scrolling at ${width}`).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize(info.project.use.viewport!);
  await page.getByRole("link", { name: "לשבוע הבא" }).focus(); await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "השבוע הבא" })).toBeVisible();
  await expect(page.locator(".path")).toContainText("אימון פרונטלי");
  await page.getByRole("link", { name: "לשבוע הזה" }).click(); await expect(page.getByRole("heading", { name: "השבוע", exact: true })).toBeVisible();
  await page.getByRole("link", { name: /^מה באימון/ }).click();
  const exercises = page.locator(`details[open]`);
  await expect(exercises.getByRole("heading", { name: "סקוואט בדיקה" })).toBeVisible();
  await expect(exercises).toContainText("בפעם הקודמת: 2 סטים של 8 חזרות · 40 ק״ג");
  await auditState(page, "/app/program workouts"); await reflow(page, "/app/program workouts");
  await page.getByRole("link", { name: "היסטוריה" }).click();
  await page.getByRole("link", { name: /^לסיכום/ }).click();
  await expect(page.getByRole("heading", { name: "האימון נשמר כמושלם" })).toBeVisible();
  // An old workout is a record, with nothing about this week.
  await expect(page.locator(".wsun")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "סקוואט בדיקה" })).toBeVisible();
});

test("the end of a workout compares with the last time from what was saved", async ({ page }) => {
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee(); skipTour(rel);
  const w = await workoutToday(coach, rel);
  await trained(trainee, booked(rel, w.assignmentId, day(0)), 40, 9);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await login(page, trainee); await page.goto(`/app/workout/${w.calendarId}`);
  await page.getByRole("button", { name: "התחלת אימון" }).click();
  const first = page.locator(".wk-ex").first();
  await first.getByLabel("משקל בקילוגרם, סט 1").fill("42.5");
  await expect(page.locator(".wk-best")).toHaveCount(0); // not before it was done
  await first.getByRole("button", { name: /בוצע\?.*סט 1/ }).click();
  await expect(first.locator(".wk-best")).toHaveText("הכי כבד שלך בתרגיל הזה");
  await expect(first.locator(".wk-done.is-new")).toHaveCount(1);
  await expect(first.locator(".wk-done.is-new path")).toHaveCSS("animation-name", "wk-draw");
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const part of [".wk-done.is-new path", ".wk-best"]) await expect(first.locator(part).first()).toHaveCSS("animation-name", "none");
  await auditState(page, "/app/workout with the heaviest set"); await reflow(page, "/app/workout with the heaviest set");
  await mark(page, 3);
  await page.getByRole("button", { name: "סיום אימון" }).click(); await page.getByRole("button", { name: "סיום ושמירה" }).click();
  await expect(page.getByRole("heading", { name: "האימון נשמר כמושלם" })).toBeFocused();
  const compared = page.locator(".wk-cmp li");
  await expect(compared.first()).toContainText("42.5 ק״ג, 2.5 ק״ג יותר מהפעם הקודמת"); await expect(compared.first()).toContainText("הכי כבד שלך בתרגיל הזה");
  await expect(compared.nth(1)).toContainText("40 ק״ג, כמו בפעם הקודמת"); await expect(compared.nth(1).locator(".wk-best")).toHaveCount(0);
  await expect(page.locator(".wsun")).toContainText("הושלם");
  await expect(page.getByRole("list", { name: "האימון במספרים" })).toContainText("4 סטים");
  await auditState(page, "a finished workout"); await reflow(page, "a finished workout");
  // The same after a reload: it comes from the database and not from the screen.
  await page.reload(); await expect(compared.first()).toContainText("42.5 ק״ג, 2.5 ק״ג יותר מהפעם הקודמת");
});

test("after a pain report the end stays quiet, also when it is opened again", async ({ page }) => {
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee(); skipTour(rel);
  const w = await workoutToday(coach, rel);
  await login(page, trainee); await page.goto(`/app/workout/${w.calendarId}`);
  await page.getByRole("button", { name: "התחלת אימון" }).click();
  await mark(page, 1);
  await page.getByRole("button", { name: "דיווח על כאב או אי-נוחות" }).click();
  await page.getByLabel("מה מרגישים ואיפה?").fill("כאב בדיקה");
  const agree = page.getByRole("dialog").getByRole("checkbox"); if (await agree.count()) await agree.check();
  await page.getByRole("button", { name: "שליחת הדיווח" }).click();
  await expect(page.getByText("הדיווח התקבל אצל אור.")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "סיום אימון" }).click(); await page.getByRole("button", { name: "סיום חלקי ושמירה" }).click();
  for (const again of [false, true]) {
    if (again) await page.reload();
    await expect(page.getByRole("heading", { name: "האימון נשמר כחלקי" })).toBeVisible();
    await expect(page.getByText("אין צורך להשלים את האימון.")).toBeVisible();
    await expect(page.locator(".wsun, .wk-facts, .wk-cmp, .wk-best")).toHaveCount(0);
  }
  await auditState(page, "a workout that ended with pain"); await reflow(page, "a workout that ended with pain");
});

test("after two weeks away the home page greets, without a list of what was missed", async ({ page }) => {
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee(); skipTour(rel);
  const w = await workoutToday(coach, rel);
  await trained(trainee, booked(rel, w.assignmentId, day(0)), 40, 13);
  booked(rel, w.assignmentId, day(-9));
  await login(page, trainee);
  const hero = page.locator(".th-hero");
  await expect(hero).toContainText("אימון בדיקה A"); await expect(hero).not.toContainText("טוב לראות");
  sql(`set session_replication_role=replica; update workout_sessions set finished_at=now()-interval '15 days' where relationship_id='${rel}'`);
  await page.reload();
  await expect(hero.getByRole("heading", { name: "טוב לראות אותך שוב" })).toBeVisible();
  await expect(hero.getByRole("button", { name: "התחלת אימון" })).toBeVisible();
  await expect(hero.getByRole("link", { name: "לכתוב לאור" })).toHaveAttribute("href", "/app/messages");
  await expect(page.locator("main")).not.toContainText("לא בוצע");
  await auditState(page, "/app after a break"); await reflow(page, "/app after a break");
  await hero.getByRole("link", { name: "לבחור יום אחר" }).click();
  await expect(page.locator(".path .is-now").getByRole("button", { name: "הזזה או ביטול" })).toBeVisible();
});

test("the sun rises only with motion allowed, and only right after the workout was saved", async ({ page }) => {
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee(); skipTour(rel);
  const w = await workoutToday(coach, rel);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await login(page, trainee); await page.goto(`/app/workout/${w.calendarId}`);
  await page.getByRole("button", { name: "התחלת אימון" }).click();
  await mark(page, 4);
  await page.getByRole("button", { name: "סיום אימון" }).click(); await page.getByRole("button", { name: "סיום ושמירה" }).click();
  const disc = page.locator(".wsun__disc");
  await expect(disc).toHaveCSS("animation-name", "wsun-rise");
  await page.emulateMedia({ reducedMotion: "reduce" }); await expect(disc).toHaveCSS("animation-name", "none");
  await page.emulateMedia({ reducedMotion: "no-preference" }); await page.reload();
  await expect(disc).toHaveCSS("animation-name", "none");
});

test("group workouts are offered on the home page and in the week, and a booked one leads to where it can be left", async ({ page }) => {
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee({ tier: "group" }); skipTour(rel);
  sql(`insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months)
    select '${rel}','group',or_private.today()-1,or_private.today()+80,3 where not exists(select from memberships where relationship_id='${rel}' and status='active')`);
  await login(page, trainee);
  const link = page.locator("main .grp-link");
  await expect(page.locator(".th-hero")).toBeVisible(); await expect(link).toHaveCount(0);
  await page.goto("/app/program"); await expect(page.locator(".pr-week")).toBeVisible(); await expect(link).toHaveCount(0);

  const group = randomUUID(), on = day(7);
  sql(`insert into group_sessions(id,coach_id,label,scheduled_at,time_zone,sign_up,capacity) values('${group}','${coach.id}','כוח בבוקר',timezone('${TZ}',date '${on}'+time '18:00'),'${TZ}','open',4)`);
  await page.goto("/app"); await expect(link).toContainText("אימון אחד פתוח להרשמה.");
  await auditState(page, "home with group workouts"); await reflow(page, "home with group workouts");
  await page.goto("/app/program"); await expect(link).toContainText("אימון אחד פתוח להרשמה.");
  await link.click(); await expect(page).toHaveURL(/\/app\/groups$/);
  await page.getByRole("button", { name: /הצטרפות/ }).click(); await page.getByRole("dialog").getByRole("button").first().click();
  await expect(page.getByText("נרשמת לאימון.")).toBeVisible();

  await page.goto(`/app/program?week=${on}`); await expect(link).toContainText("האימון הקרוב שלך");
  const row = page.locator(".path__card").filter({ hasText: "מפגש קבוצתי" });
  await expect(row).toHaveCount(1); await expect(row.getByRole("button")).toHaveCount(0);
  await auditState(page, "week with a group workout"); await reflow(page, "week with a group workout");
  await row.getByRole("link", { name: /פרטים ויציאה/ }).click(); await expect(page).toHaveURL(/\/app\/groups$/);
  await page.getByRole("button", { name: /יציאה מהאימון/ }).click(); await page.getByRole("dialog").getByRole("button").first().click();
  await expect(page.getByText("יצאת מהאימון.")).toBeVisible();
  await page.goto(`/app/program?week=${on}`); await expect(row.getByRole("link", { name: /פרטים ויציאה/ })).toHaveCount(0);
  // An offered place comes first.
  sql(`set session_replication_role=replica; delete from or_private.group_requests where group_session_id='${group}';
    insert into or_private.group_requests(group_session_id,relationship_id,state,offer_until,created_at,changed_at) values('${group}','${rel}','offered',now()+interval '5 hours',now(),now())`);
  await page.goto("/app"); await expect(link).toContainText("התפנה מקום"); await auditState(page, "home with an offered place");
});

test("a trainee with both kinds of workouts chooses which of them to see", async ({ page }) => {
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee(); skipTour(rel);
  const w = await workoutToday(coach, rel);
  sql(`set session_replication_role=replica; update calendar_workouts set kind='self' where id='${w.calendarId}'`);
  await login(page, trainee); await page.goto("/app/program");
  const ways = page.getByRole("navigation", { name: "איזה אימונים להציג" }), path = page.locator(".path");
  await expect(path).toContainText("אימון בדיקה A");
  await expect(ways).toHaveCount(0); // One kind only, so there is nothing to choose.
  booked(rel, null, day(0)); booked(rel, null, day(8));
  await page.reload();
  await expect(path).toContainText("אימון פרונטלי");
  await ways.getByRole("link", { name: "אונליין" }).click();
  await expect(ways.getByRole("link", { name: "אונליין" })).toHaveAttribute("aria-current", "page");
  await expect(path).toContainText("אימון בדיקה A"); await expect(path).not.toContainText("אימון פרונטלי");
  await expect(page.getByRole("region", { name: "בהמשך" })).toContainText("אין אימוני אונליין");
  await auditState(page, "online workouts only"); await reflow(page, "online workouts only");
  await ways.getByRole("link", { name: "פרונטלי" }).click();
  await expect(path).toContainText("אימון פרונטלי"); await expect(path).not.toContainText("אימון בדיקה A");
  // The choice stays when moving between weeks.
  await page.getByRole("link", { name: "לשבוע הבא" }).click();
  await expect(page).toHaveURL(/way=frontal/);
});
