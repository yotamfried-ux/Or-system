import { randomUUID } from "node:crypto";
import type { Browser } from "@playwright/test";
import { expect, test, type Page } from "./test";
import { coachAndTrainee, extraRoster, login, sql, TZ, workoutToday, type Account } from "./fixtures";
import { auditState, reflow } from "../accessibility/check";
import { addDaysIso, localDate } from "../../src/lib/dates";

// A workout with Or: without a program, with a length of its own, for several people at once, and moved by the trainee.
const day = (n: number) => addDaysIso(localDate(new Date()), n);
const row = (id: string) => sql(`select concat_ws(' ',state,kind,duration_minutes,to_char(timezone('${TZ}',scheduled_at),'YYYY-MM-DD HH24:MI'),move_state) from calendar_workouts where id='${id}'`);
const dialog = (page: Page) => page.getByRole("dialog");
const undo = (page: Page) => page.locator(".undo-bar").getByRole("button", { name: "ביטול", exact: true });
const membership = (rel: string, tier: string) => sql(`insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months)
  select '${rel}','${tier}',or_private.today()-1,or_private.today()+80,3 where not exists(select from memberships where relationship_id='${rel}' and status='active')`);
async function other(browser: Browser, baseURL: string | undefined, who: Account) {
  const context = await browser.newContext({ baseURL, locale: "he-IL", timezoneId: TZ, viewport: { width: 390, height: 844 } });
  const page = await context.newPage(); await login(page, who); return page;
}
/** A workout with the coach, without a program. */
function plan(rel: string, date: string, time: string) {
  const id = randomUUID();
  sql(`insert into calendar_workouts(id,relationship_id,scheduled_at,time_zone,kind) values('${id}','${rel}',timezone('${TZ}',date '${date}'+time '${time}'),'${TZ}','coach')`);
  return id;
}

test("whoever has no program is booked with a day, an hour and any length, and sees it", async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const { coach, trainee, relationshipId } = await coachAndTrainee({ tier: "personal" });
  await login(page, coach);
  await page.goto(`/coach/calendar?view=day&w=${day(8)}`);
  await page.getByRole("button", { name: "אימון חדש" }).click();
  const form = dialog(page).getByRole("form", { name: "אימון חדש" });
  await form.getByRole("radio", { name: trainee.name }).click();
  await expect(form.getByLabel("תאריך")).toBeFocused();
  await form.getByLabel("שעה").selectOption("17:15");
  await form.getByRole("radio", { name: "אחר" }).check();
  await form.getByLabel("כמה דקות").fill("300");
  await form.getByRole("button", { name: "קביעת האימון" }).click();
  await expect(dialog(page)).toBeVisible(); // four hours at most, and the field says so
  await form.getByLabel("כמה דקות").fill("47");
  await expect(form).toContainText("17:15–18:02");
  await auditState(page, "new workout without a program"); await reflow(page, "new workout without a program");
  await form.getByRole("button", { name: "קביעת האימון" }).click();
  await expect(dialog(page)).toHaveCount(0);
  const id = sql(`select id from calendar_workouts where relationship_id='${relationshipId}'`);
  expect(row(id)).toBe(`planned coach 47 ${day(8)} 17:15`);
  await expect(page.locator(`[data-entry="${id}"]`)).toContainText("אימון פרונטלי");

  await page.goto(`/coach/clients/${relationshipId}`);
  await expect(page.locator(".cp-now")).toContainText("אימון פרונטלי");
  await page.goto(`/coach/clients/${relationshipId}?tab=training`);
  await page.getByRole("link", { name: "אימון פרונטלי" }).click();
  await expect(dialog(page)).toContainText(trainee.name);
  await expect(dialog(page).getByRole("button", { name: "התקיים", exact: true })).toHaveCount(0); // still ahead

  const hers = await other(browser, baseURL, trainee);
  try {
    await expect(hers.locator(".th-hero")).toContainText("אימון פרונטלי");
    await expect(hers.locator(".th-hero").getByRole("button")).toHaveCount(0);
    await hers.goto("/app/program");
    await expect(hers.locator(".pr-week")).toContainText("אימון פרונטלי");
    await expect(hers.getByRole("link", { name: /^לאימון/ })).toHaveCount(0);
    await auditState(hers, "trainee calendar with a workout with Or"); await reflow(hers, "trainee calendar with a workout with Or");
    await hers.goto(`/app/workout/${id}`);
    await expect(hers.locator("main")).toContainText("אין מה להפעיל כאן");
    await expect(hers.locator("main").getByRole("button")).toHaveCount(0);
    await auditState(hers, "workout with Or");
  } finally { await hers.context().close(); }
});

test("the coach marks that it took place, corrects it, and it counts like any other", async ({ page }) => {
  const { coach, relationshipId } = await coachAndTrainee({ tier: "personal" });
  membership(relationshipId, "personal");
  sql(`update memberships set initial_sessions=5,remaining_sessions=5 where relationship_id='${relationshipId}'`);
  const id = plan(relationshipId, day(8), "10:00");
  sql(`set session_replication_role=replica; update calendar_workouts set scheduled_at=timezone('${TZ}',date '${day(-1)}'+time '10:00') where id='${id}'`);
  const left = () => sql(`select remaining_sessions from memberships where relationship_id='${relationshipId}' and status='active'`);
  await login(page, coach);
  await page.goto(`/coach/calendar?view=day&w=${day(-1)}`);
  const item = page.locator(`[data-entry="${id}"]`);
  await expect(item).toContainText("עוד לא סומן");
  await item.click();
  await auditState(page, "mark a workout"); await reflow(page, "mark a workout");
  await dialog(page).getByRole("button", { name: "התקיים", exact: true }).click();
  await expect(item).toContainText("בוצע");
  expect(left()).toBe("4");
  await undo(page).click();
  await expect(item).toContainText("עוד לא סומן");
  expect(left()).toBe("5");
  await item.click();
  await dialog(page).getByRole("button", { name: "לא התקיים" }).click();
  await expect(item).toContainText("לא התקיים");
  await item.click();
  await dialog(page).getByRole("button", { name: "התקיים", exact: true }).click();
  await expect(item).toContainText("בוצע");
  expect(left()).toBe("4");
  await page.goto(`/coach/clients/${relationshipId}`);
  await expect(page.locator(".cp-now")).toContainText("אימון פרונטלי");
  await expect(page.locator(".cp-now")).toContainText("בוצע");
});

test("a group is booked with its people in one step, with a program and without", async ({ page }) => {
  test.setTimeout(120_000);
  const { coach, trainee, relationshipId } = await coachAndTrainee({ tier: "group" });
  membership(relationshipId, "group");
  await workoutToday(coach, relationshipId);
  const people = extraRoster(coach, 9);
  for (const p of people.slice(0, 8)) membership(p.rel, "group");
  plan(people[2].rel, day(9), "09:30");
  await login(page, coach);
  await page.goto(`/coach/calendar?view=day&w=${day(9)}`);
  await page.getByRole("button", { name: "אימון חדש" }).click();
  const panel = dialog(page);
  await panel.getByRole("radio", { name: "לקבוצה" }).check();
  await panel.getByLabel("שם הקבוצה").fill("קבוצת בוקר");
  await panel.getByLabel("שעה").selectOption("09:00");
  await expect(panel.getByRole("checkbox", { name: people[8].name })).toHaveCount(0); // no group membership
  await panel.getByRole("checkbox", { name: trainee.name }).check();
  await expect(panel.getByLabel(`האימון של ${trainee.name}`)).toContainText("אימון בדיקה A");
  await panel.getByLabel("חיפוש לפי שם").fill("Roster-00");
  for (const n of [0, 1, 2]) await panel.getByRole("checkbox", { name: people[n].name }).check();
  await expect(panel).toContainText("סימנת 4");
  await auditState(page, "new group with people"); await reflow(page, "new group with people");
  await panel.getByRole("button", { name: "קביעת האימון" }).click();
  await expect(panel.getByRole("alert")).toContainText(`הזמן הזה תפוס אצלך: ${people[2].name}`);
  expect(sql(`select count(*) from group_sessions where coach_id='${coach.id}'`)).toBe("0"); // all or nothing
  await panel.getByRole("button", { name: "לקבוע בכל זאת" }).click();
  await expect(panel.getByRole("alert")).toContainText(`ל${people[2].name} כבר יש אימון`);
  await panel.getByRole("button", { name: "לקבוע בכל זאת" }).click();
  await expect(panel).toHaveCount(0);
  const group = page.locator(".ev.is-group");
  await expect(group).toContainText("4 משתתפות");
  await group.click();
  for (const n of [3, 4]) await panel.getByRole("checkbox", { name: people[n].name }).check();
  await panel.getByRole("button", { name: "הוספת 2 משתתפות" }).click();
  await expect(panel).toContainText("משתתפות: 6");
  await auditState(page, "group with people"); await reflow(page, "group with people");

  // After it took place: everyone without a program with one press, and one of them corrected.
  sql(`set session_replication_role=replica; update group_sessions set scheduled_at=scheduled_at-interval '10 days' where coach_id='${coach.id}';
    update calendar_workouts c set scheduled_at=c.scheduled_at-interval '10 days' from group_session_participants p where p.calendar_workout_id=c.id and p.relationship_id in ('${[relationshipId, ...people.map((p) => p.rel)].join("','")}')`);
  await page.goto(`/coach/calendar?view=day&w=${day(-1)}`);
  await expect(group).toContainText("עוד לא סומן");
  await group.click();
  await panel.getByRole("button", { name: "האימון התקיים, כולן היו" }).click();
  await expect(panel).toContainText("5 משתתפות: התקיים");
  await panel.getByRole("group", { name: new RegExp(people[1].name) }).getByRole("button", { name: "לא היה" }).click();
  await expect(panel).toContainText(`${people[1].name}: לא התקיים`);
  expect(sql(`select count(*) filter (where c.state='completed')||' '||count(*) filter (where c.missed_at is not null) from calendar_workouts c join group_session_participants p on p.calendar_workout_id=c.id join group_sessions g on g.id=p.group_session_id where g.coach_id='${coach.id}'`)).toBe("4 1");
  await auditState(page, "group after it took place"); await reflow(page, "group after it took place");
});

test("the chosen day stays readable under the pointer, with the keyboard and while pressed", async ({ page }) => {
  // On a phone too: after a touch the last thing touched stays hovered.
  const { coach } = await coachAndTrainee();
  await login(page, coach);
  await page.goto(`/coach/calendar?view=day&w=${day(0)}`);
  const strip = page.locator(".cal-strip"), chosen = strip.locator("[aria-current]");
  const colours = () => chosen.evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e.querySelector("b")!).color]);
  const rest = await colours();
  await chosen.hover(); expect(await colours()).toEqual(rest);
  await auditState(page, "chosen day under the pointer");
  await page.mouse.down(); expect(await colours()).toEqual(rest); await page.mouse.move(0, 0); await page.mouse.up();
  await chosen.focus(); expect(await colours()).toEqual(rest);
  const another = strip.locator("a:not([aria-current])").first();
  await another.hover();
  await auditState(page, "another day under the pointer");
});

const wait = (page: Page) => page.getByRole("region", { name: /להעברת אימון|אין עוד בקשות/ });
async function moves(hers: Page, date: string, time: string) {
  await hers.goto("/app/program"); await hers.waitForLoadState("networkidle");
  await hers.getByRole("button", { name: "הזזה או ביטול" }).first().click();
  const d = dialog(hers);
  await expect(d).toContainText("ממתין לאישור של אור");
  await d.getByLabel("תאריך").fill(date);
  await expect(d.getByLabel("שעה").locator(`option[value="${time}"], option:text-is("${time}")`)).toHaveCount(1);
  await d.getByLabel("שעה").selectOption(time);
  await d.getByRole("button", { name: "הזזה למועד החדש" }).click();
  await expect(d).toHaveCount(0);
}

test("a trainee moves her workout, and the coach approves or declines it from any page", async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000);
  const { coach, trainee, relationshipId } = await coachAndTrainee({ tier: "personal" });
  const id = plan(relationshipId, day(8), "10:00");
  const hers = await other(browser, baseURL, trainee);
  try {
    await moves(hers, day(9), "11:00");
    expect(row(id)).toBe(`planned coach 60 ${day(9)} 11:00 waiting`);
    await expect(hers.locator(".pr-week")).toContainText("ממתין לאישור של אור");
    await auditState(hers, "a move that waits"); await reflow(hers, "a move that waits");
    await hers.goto("/app"); await expect(hers.locator(".th-hero")).toContainText("ממתין לאישור של אור");

    await login(page, coach);
    await page.goto("/coach/programs");
    await expect(wait(page)).toContainText("בקשה אחת להעברת אימון");
    await expect(wait(page)).toContainText("11:00");
    await expect(page.locator(":focus")).toHaveCount(0); // it came up without taking the focus
    await auditState(page, "a request on another page"); await reflow(page, "a request on another page");
    // Made small it stays, and comes back.
    await wait(page).getByRole("button", { name: "הקטנה, לטפל אחר כך" }).click();
    const small = page.getByRole("button", { name: "בקשה אחת להעברת אימון" });
    await expect(small).toBeFocused();
    await auditState(page, "a request made small");
    await page.reload(); await expect(wait(page)).toBeVisible();
    await wait(page).getByRole("button", { name: /^אישור/ }).click();
    await expect(wait(page)).toContainText("אושר");
    expect(row(id)).toBe(`planned coach 60 ${day(9)} 11:00`);
    await wait(page).getByRole("button", { name: "סגירה" }).click();
    await expect(wait(page)).toHaveCount(0);
    await hers.goto("/app/program"); await expect(hers.getByText("ממתין לאישור של אור")).toHaveCount(0);

    // Declined, taken back, and declined in the calendar.
    await moves(hers, day(10), "12:00");
    await page.goto("/coach/clients");
    await wait(page).getByRole("button", { name: /^לא לאשר/ }).click();
    await expect(wait(page)).toContainText("חזר למועד הקודם");
    expect(row(id)).toBe(`planned coach 60 ${day(9)} 11:00 declined`);
    await wait(page).getByRole("button", { name: "ביטול", exact: true }).click();
    await expect(wait(page)).toContainText("12:00");
    expect(row(id)).toBe(`planned coach 60 ${day(10)} 12:00 waiting`);
    await page.goto("/coach");
    await expect(page.locator(".queue li").filter({ hasText: "בקשה להעביר אימון" }).getByRole("button")).toHaveCount(0);
    await page.locator(".queue li").filter({ hasText: "בקשה להעביר אימון" }).getByRole("link", { name: "לאישור" }).click();
    await expect(dialog(page)).toContainText("מחכה לאישור שלך");
    await auditState(page, "a request in the calendar"); await reflow(page, "a request in the calendar");
    await dialog(page).getByRole("button", { name: "סגירה" }).click();
    await expect(page.locator(`[data-entry="${id}"]:visible`)).toContainText("לאישור");
    await auditState(page, "calendar with a request"); await reflow(page, "calendar with a request");
    await wait(page).getByRole("link", { name: /^ללוח/ }).click();
    await dialog(page).getByRole("button", { name: "לא לאשר" }).click();
    await expect(dialog(page)).toHaveCount(0);
    expect(row(id)).toBe(`planned coach 60 ${day(9)} 11:00 declined`);
    await expect(wait(page)).toHaveCount(0);
    await hers.goto("/app/program"); await expect(hers.locator(".pr-week")).toContainText("לא אושר");
    await auditState(hers, "a declined move"); await reflow(hers, "a declined move");
  } finally { await hers.context().close(); }
});

test("several requests, one of them changed meanwhile and one whose earlier time is taken or over", async ({ page }) => {
  const { coach, relationshipId } = await coachAndTrainee({ tier: "personal" });
  const people = extraRoster(coach, 3), ids = [relationshipId, people[0].rel, people[1].rel].map((rel, i) => plan(rel, day(8 + i), "10:00"));
  const ask = (id: string, from: string) => sql(`update calendar_workouts set move_state='waiting',move_from=${from},move_asked_at=now(),revision=revision+1 where id='${id}'`);
  ids.forEach((id, i) => ask(id, `timezone('${TZ}',date '${day(5 + i)}'+time '10:00')`));
  plan(people[2].rel, day(6), "10:30");
  await login(page, coach);
  await page.goto("/coach/clients");
  await expect(wait(page)).toContainText("3 בקשות להעברת אימון");
  await auditState(page, "several requests"); await reflow(page, "several requests");
  const of = (n: number) => wait(page).getByRole("listitem").nth(n);
  // An open screen hears of a change within two seconds. A press that comes before that is what is tried here, so the news is held back.
  const news = "**/api/v1/messages", hold = () => page.route(news, (route) => route.abort());
  await hold();
  sql(`update calendar_workouts set revision=revision+1 where id='${ids[0]}'`);
  await of(0).getByRole("button", { name: /^אישור/ }).click();
  await expect(wait(page).getByRole("alert")).toContainText("השתנתה או כבר נענתה");
  await page.unroute(news);
  await expect(async () => { await of(0).getByRole("button", { name: /^אישור/ }).click(); await expect(wait(page)).toContainText("אושר", { timeout: 1500 }); }).toPass();
  // The earlier time of the next one is taken.
  await of(0).getByRole("button", { name: /^לא לאשר/ }).click();
  await expect(wait(page).getByRole("alert")).toContainText("תפוס");
  await of(0).getByRole("button", { name: "להחזיר בכל זאת" }).click();
  await expect(wait(page)).toContainText("בקשה אחת");
  await hold();
  sql(`update calendar_workouts set move_from=now()-interval '1 hour' where id='${ids[2]}'`);
  await of(0).getByRole("button", { name: /^לא לאשר/ }).click();
  await expect(wait(page).getByRole("alert")).toContainText("כבר עבר");
  await page.unroute(news);
  await of(0).getByRole("link", { name: /בחירת מועד אחר/ }).click();
  await dialog(page).getByRole("button", { name: "בחירת מועד אחר" }).click();
  await dialog(page).getByLabel("תאריך").fill(day(12));
  await dialog(page).getByLabel("שעה").selectOption("16:00");
  await dialog(page).getByRole("button", { name: "שמירה" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(wait(page)).toHaveCount(0);
  expect(row(ids[2])).toBe(`planned coach 60 ${day(12)} 16:00`);
});

test("the coach adds a length of her own, uses it, and takes it off the list", async ({ page }) => {
  const { coach, relationshipId } = await coachAndTrainee();
  sql(`insert into or_private.owner_grants(profile_id) values ('${coach.id}')`);
  await login(page, coach);
  // The list belongs to the whole business. The usual length is not touched, and the new one is removed at the end.
  const lengths = page.getByRole("form", { name: "אורך נוסף" });
  await page.goto("/coach/settings/hours");
  await lengths.getByLabel("אורך נוסף, בדקות").fill("47");
  await lengths.getByRole("button", { name: "הוספה" }).click();
  const remove = page.getByRole("button", { name: /^הסרה.*47/ });
  await expect(remove).toBeVisible();
  await lengths.getByLabel("אורך נוסף, בדקות").fill("47");
  await expect(lengths.getByRole("status")).toContainText("כבר ברשימה");
  await auditState(page, "lengths"); await reflow(page, "lengths");
  await page.goto(`/coach/calendar?new=1&rel=${relationshipId}`);
  await expect(dialog(page).getByRole("radio", { name: "47", exact: true })).toBeVisible();
  await page.goto("/coach/settings/hours");
  await remove.click();
  await expect(remove).toHaveCount(0);
  await page.goto(`/coach/calendar?new=1&rel=${relationshipId}`);
  await expect(dialog(page).getByRole("radio", { name: "אחר" })).toBeVisible();
  await expect(dialog(page).getByRole("radio", { name: "47", exact: true })).toHaveCount(0);
});
