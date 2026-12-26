import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "./test";
import { coachAndTrainee, extraRoster, login, rpc, sql, TZ, workoutToday } from "./fixtures";
import { auditState, reflow } from "../accessibility/check";
import { addDaysIso, localDate } from "../../src/lib/dates";

// What a trainee may do with a workout, as her screen says it. That the server decides the same for every combination is in q2_booking_matrix.sql.
const day = (n: number) => addDaysIso(localDate(new Date()), n);
const row = (id: string) => sql(`select concat_ws(' ',state,has_time::text,to_char(timezone('${TZ}',scheduled_at),'YYYY-MM-DD HH24:MI')) from calendar_workouts where id='${id}'`);
const dialog = (page: Page) => page.getByRole("dialog");

async function setup(page: Page, rules: object, kind = "coach") {
  const { coach, trainee, relationshipId } = await coachAndTrainee({ tier: "personal" });
  const s = await workoutToday(coach, relationshipId), other = extraRoster(coach, 1)[0];
  // The rules of this workout alone. They are never the rules of the business, so other tests do not notice.
  const policy = randomUUID();
  sql(`insert into business_setting_versions(id,category,version,state,settings,effective_from,change_reason,published_at)
    select '${policy}','profile',coalesce(max(version),0)+1,'published','${JSON.stringify(rules)}','2100-01-01','synthetic',now() from business_setting_versions where category='profile';
    set session_replication_role=replica;
    update calendar_workouts set kind='${kind}',booking_policy_version_id='${policy}',scheduled_at=timezone('${TZ}',date '${day(4)}'+time '10:00') where id='${s.calendarId}';
    insert into calendar_workouts(id,relationship_id,assignment_id,workout_key,scheduled_at,time_zone,kind,duration_minutes)
      select gen_random_uuid(),'${other.rel}','${s.assignmentId}','A',timezone('${TZ}',date '${day(6)}'+time '09:00'),'${TZ}','coach',60;`);
  await login(page, trainee);
  await page.goto("/app/program");
  return { coach, trainee, relationshipId, id: s.calendarId, assignmentId: s.assignmentId, other };
}
const open = async (page: Page) => { await page.waitForLoadState("networkidle"); await page.getByRole("button", { name: "הזזה או ביטול" }).click(); await expect(dialog(page).getByText("טוען…")).toHaveCount(0); };

test("only the coach moves: the screen says to write to her, and cancelling stays open", async ({ page }) => {
  const { id } = await setup(page, { approval_required: true });
  await expect(page.locator(".pr-week")).toContainText("עם אור");
  await open(page);
  await expect(dialog(page)).toContainText("כדי להזיז אימון עם אור צריך לכתוב לה");
  await expect(dialog(page).getByLabel("תאריך")).toHaveCount(0);
  await expect(dialog(page).getByRole("link", { name: "לכתוב לאור" })).toHaveAttribute("href", "/app/messages");
  await auditState(page, "trainee cannot move"); await reflow(page, "trainee cannot move");
  await dialog(page).getByRole("button", { name: "ביטול האימון" }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(row(id)).toContain("cancelled");
});

test("too late to change: neither button is offered, and each has its reason", async ({ page }) => {
  await setup(page, { modes: { personal: { reschedule_notice_minutes: 7200, cancel_notice_minutes: 7200 } } });
  await open(page);
  await expect(dialog(page)).toContainText("כבר אי אפשר להזיז");
  await expect(dialog(page)).toContainText("כבר אי אפשר לבטל");
  await expect(dialog(page).getByRole("button", { name: /הזזה למועד|ביטול האימון/ })).toHaveCount(0);
});

test("only hours that the server accepts are offered, and a day without any says why", async ({ page }) => {
  const hours = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["08:00", "12:00"]]]));
  const { id, other, assignmentId } = await setup(page, { modes: { personal: { availability: hours, min_lead_minutes: 4320, horizon_days: 14 } } });
  await open(page);
  const d = dialog(page), date = d.getByLabel("תאריך"), hour = d.getByLabel("שעה"), offered = () => hour.locator("option").evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
  await expect(d).toContainText("עד שבועיים קדימה"); await expect(d).toContainText("לפחות בעוד 3 ימים");
  await date.fill(day(6));
  // 09:00 to 10:00 is taken, and the last workout has to end at 12:00.
  await expect.poll(offered).toEqual(["08:00", "10:00", "10:15", "10:30", "10:45", "11:00"]);
  await auditState(page, "trainee moves a workout"); await reflow(page, "trainee moves a workout");
  for (const [n, why] of [[1, "קרוב מדי"], [15, "רחוק מדי"]] as const) {
    await date.fill(day(n));
    await expect(d.getByRole("status")).toContainText(why);
    expect(await offered()).toEqual([]);
  }
  await d.getByRole("button", { name: "הזזה למועד החדש" }).click();
  await expect(date).toBeFocused();
  // Taken by somebody else after the list was shown.
  await date.fill(day(7)); await expect.poll(offered).toContain("08:00");
  await hour.selectOption("08:00");
  sql(`set session_replication_role=replica; insert into calendar_workouts(id,relationship_id,assignment_id,workout_key,scheduled_at,time_zone,kind,duration_minutes)
    select gen_random_uuid(),'${other.rel}','${assignmentId}','A',timezone('${TZ}',date '${day(7)}'+time '08:00'),'${TZ}','coach',60`);
  await d.getByRole("button", { name: "הזזה למועד החדש" }).click();
  await expect(d.getByRole("alert")).toContainText("כבר תפוסה");
  await expect.poll(offered).not.toContain("08:00");
  expect(row(id)).toBe(`planned true ${day(4)} 10:00`);
  await hour.selectOption("09:00");
  await d.getByRole("button", { name: "הזזה למועד החדש" }).click();
  await expect(d).toHaveCount(0);
  expect(row(id)).toBe(`planned true ${day(7)} 09:00`);
  await expect(page.locator(".pr-week")).toContainText("09:00");
});

test("a workout alone moves to any day, also without an hour", async ({ page }) => {
  const { id } = await setup(page, { approval_required: true, modes: { personal: { horizon_days: 1, reschedule_notice_minutes: 43200 } } }, "self");
  await expect(page.locator(".pr-week")).toContainText("אימון עצמאי");
  await open(page);
  await dialog(page).getByLabel("תאריך").fill(day(40));
  await dialog(page).getByLabel("שעה").fill("");
  await dialog(page).getByRole("button", { name: "הזזה למועד החדש" }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(row(id)).toBe(`planned false ${day(40)} 23:59`);
  await expect(page.locator(".pr-week")).toContainText("בלי שעה");
  await page.goto("/app");
  await expect(page.locator("main")).not.toContainText("23:59");
});

test("a group workout says who sets its time", async ({ page }) => {
  const { coach, id, relationshipId } = await setup(page, {});
  const group = randomUUID();
  await rpc(coach.client, "create_group_session_v1", { p_id: group, p_label: "קבוצת בדיקה", p_scheduled_at: sql(`select to_char(scheduled_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') from calendar_workouts where id='${id}'`), p_time_zone: TZ });
  sql(`insert into group_session_participants(group_session_id,relationship_id,calendar_workout_id,request_id) values('${group}','${relationshipId}','${id}','${randomUUID()}')`);
  await page.reload();
  await expect(page.locator(".pr-week")).toContainText("את המועד קובעת אור");
  await expect(page.getByRole("button", { name: "הזזה או ביטול" })).toHaveCount(0);
});

test("each row gives its text the whole width of a phone, with the buttons below, also for a long name", async ({ page }) => {
  const { id, assignmentId } = await setup(page, {});
  const long = "אימון A · רגליים, גב תחתון וליבה עם משקולות וגומיות התנגדות";
  sql(`set session_replication_role=replica;
    update program_versions v set workouts=jsonb_set(workouts,'{0,name}',to_jsonb('${long}'::text)) from program_assignments a where a.id='${assignmentId}' and v.program_id=a.program_id and v.version=a.program_version;
    insert into calendar_workouts(id,relationship_id,assignment_id,workout_key,scheduled_at,time_zone,kind,state,duration_minutes)
      select gen_random_uuid(),relationship_id,assignment_id,'A',timezone('${TZ}',d+t),'${TZ}',k,s,60 from calendar_workouts,
        (values (date '${day(0)}',time '23:30','coach','planned'),(date '${day(1)}',time '18:00','self','planned'),(date '${day(-2)}',time '09:00','coach','completed')) v(d,t,k,s) where id='${id}';`);
  await page.reload();
  // Those of this week stand on its line, always one below the other. The others are rows of a list, here and in the history.
  const cards = page.locator(".path__card"), rows = page.locator(".tc-row");
  // On Sunday and on Monday the one of two days ago belongs to the week before.
  await expect(cards.or(rows)).toHaveCount(new Date(day(0) + "T00:00:00Z").getUTCDay() < 2 ? 3 : 4);
  const fits = async () => { for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const card of await cards.all()) {
      const [text, acts] = await Promise.all([card.locator(".tc-row__what").boundingBox(), card.locator(".tc-row__acts").boundingBox()]);
      if (acts) expect(acts.y).toBeGreaterThan(text!.y + text!.height);
    }
    for (const row of await rows.all()) {
      const [r, text, acts] = await Promise.all([row.boundingBox(), row.locator(".tc-row__what").boundingBox(), row.locator(".tc-row__acts").boundingBox()]);
      if (width < 600 || (await row.locator("..").boundingBox())!.width < 620) { expect(text!.width).toBeGreaterThan(r!.width - 1); expect(acts!.y).toBeGreaterThan(text!.y + text!.height); }
      else expect(acts!.y).toBeLessThan(text!.y + text!.height);
    }
  } };
  await fits();
  await auditState(page, "trainee week and list"); await reflow(page, "trainee week and list");
  await page.goto("/app/program?part=history");
  await expect(rows).toHaveCount(1);
  await fits();
  await auditState(page, "trainee history"); await reflow(page, "trainee history");
});
