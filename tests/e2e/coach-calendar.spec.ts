import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "./test";
import { coachAndTrainee, extraRoster, login, rpc, sql, TZ, workoutToday } from "./fixtures";
import { auditState, reflow } from "../accessibility/check";
import { addDaysIso, localDate, weekRange } from "../../src/lib/dates";

// The coach's own calendar: day, week and month, one panel for everything, moving by hand, and undo.
const day = (days: number) => addDaysIso(localDate(new Date()), days);
const at = (date: string, time: string) => sql(`select to_char((date '${date}'+time '${time}') at time zone '${TZ}' at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')`);
/** Sunday to Saturday of a week that is entirely ahead. */
const next = weekRange(new Date(Date.now() + 14 * 864e5)).days;
const row = (id: string) => sql(`select concat_ws(' ',state,kind,duration_minutes,to_char(timezone('${TZ}',scheduled_at),'YYYY-MM-DD HH24:MI')) from calendar_workouts where id='${id}'`);
const panel = (page: Page) => page.getByRole("dialog");
const undo = (page: Page) => page.locator(".undo-bar");

async function setup(page: Page, others = 0) {
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  const s = await workoutToday(coach, relationshipId);
  sql(`update calendar_workouts set kind='coach' where id='${s.calendarId}'`);
  const people = others ? extraRoster(coach, others) : [];
  for (const p of people) sql(`insert into program_assignments(id,relationship_id,program_id,program_version) values(gen_random_uuid(),'${p.rel}','${s.programId}',1)`);
  const book = (date: string, time: string, kind = "coach", rel = relationshipId, minutes = 60, state = "planned") => {
    const id = randomUUID();
    sql(`insert into calendar_workouts(id,relationship_id,assignment_id,workout_key,scheduled_at,time_zone,kind,duration_minutes,state)
      select '${id}','${rel}',id,'A','${at(date, time)}','${TZ}','${kind}',${minutes},'${state}' from program_assignments where relationship_id='${rel}' and ended_at is null limit 1`);
    return id;
  };
  await login(page, coach);
  return { coach, trainee, relationshipId, people, book, assignmentId: s.assignmentId };
}
/** A finger: rests, then moves, then lets go. */
async function finger(page: Page, from: [number, number], to: [number, number], rest: number) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", p?: [number, number]) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
  await send("touchStart", from);
  await page.waitForTimeout(rest);
  for (let i = 1; i <= 8; i++) { await send("touchMove", [from[0] + (to[0] - from[0]) * i / 8, from[1] + (to[1] - from[1]) * i / 8]); await page.waitForTimeout(20); }
  await send("touchEnd");
}

test("day, week and month show the same workouts, and a phone week shows all seven days", async ({ page, isMobile }) => {
  const { book, trainee } = await setup(page);
  for (const [i, time] of [[0, "08:00"], [2, "17:00"], [6, "09:30"]] as const) book(next[i], time);
  book(next[2], "12:00", "self");
  await page.goto(`/coach/calendar?view=week&w=${next[3]}`);
  const items = page.locator("[data-entry]");
  await expect(items).toHaveCount(3);
  if (isMobile) {
    await expect(page.locator(".cal-rows > li")).toHaveCount(7);
    for (const li of await page.locator(".cal-rows > li").all()) await expect(li.locator("> a")).toBeVisible();
  } else await expect(page.locator(".tg__head a")).toHaveCount(7);
  await auditState(page, "calendar week"); await reflow(page, "calendar week");
  // One press shows the other calendar: what is done alone, without hours. It stays while the views change, and after a reload.
  const way = page.getByRole("group", { name: "איזה יומן" });
  await way.getByRole("button", { name: "אונליין" }).click();
  await expect(items).toHaveCount(1);
  await expect(page.locator(".tg__hours")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "אימון חדש" })).toHaveCount(0);
  await auditState(page, "online calendar week"); await reflow(page, "online calendar week");
  await page.reload(); await expect(items).toHaveCount(1);
  await page.getByRole("navigation", { name: "תצוגה" }).getByRole("link", { name: "יום" }).click();
  await expect(page.locator(".cal-seg [aria-current]")).toHaveText("יום");
  await expect(way.getByRole("button", { name: "אונליין" })).toHaveAttribute("aria-pressed", "true");
  await auditState(page, "online calendar day"); await reflow(page, "online calendar day");
  await way.getByRole("button", { name: "פרונטלי" }).click();

  await page.getByRole("navigation", { name: "תצוגה" }).getByRole("link", { name: "חודש" }).click();
  await expect(page.locator(".mo li")).not.toHaveCount(0);
  await auditState(page, "calendar month"); await reflow(page, "calendar month");
  await page.locator(`.mo li > a[href$="w=${next[2]}"]`).click();
  await expect(items).toHaveCount(1);
  await auditState(page, "calendar day"); await reflow(page, "calendar day");
  await expect(items.filter({ hasText: "17:00" })).toContainText(trainee.name);
  await page.getByRole("link", { name: "היום הבא" }).click();
  await expect(items).toHaveCount(0);
});

test("without a chosen view a phone opens on the day and a computer on the week", async ({ page, isMobile }) => {
  await setup(page);
  await page.goto("/coach/calendar");
  await expect(page.getByRole("navigation", { name: "תצוגה" }).locator("[aria-current]")).toHaveText(isMobile ? "יום" : "שבוע");
  await expect(page.locator(".tg:visible")).toHaveCount(1);
});

test("an empty place opens the panel with its day and hour, and booking can be undone", async ({ page }) => {
  const { trainee, relationshipId } = await setup(page);
  await page.goto(`/coach/calendar?view=day&w=${next[1]}`);
  await page.waitForLoadState("networkidle");
  const column = page.locator(`.tg__day[data-drop="${next[1]}"]`);
  const press = async () => { const box = (await column.boundingBox())!; const hours = await column.evaluate((e) => (Number(e.dataset.to) - Number(e.dataset.from)) / 60); const y = box.height / hours * 4 + 5; await column.click({ position: { x: box.width / 2, y } }); };
  await press();
  const form = panel(page).getByRole("form", { name: "אימון חדש" });
  // Every way out, and the page stays where it was.
  const top = await page.evaluate(() => scrollY);
  await page.keyboard.press("Escape"); await expect(panel(page)).toHaveCount(0);
  await press(); await panel(page).getByRole("button", { name: "סגירה" }).click(); await expect(panel(page)).toHaveCount(0);
  await press(); await page.locator(".dialog-overlay").click({ position: { x: 5, y: 5 } }); await expect(panel(page)).toHaveCount(0);
  expect(Math.abs(await page.evaluate(() => scrollY) - top)).toBeLessThan(400);
  await press();
  await form.getByRole("button", { name: "קביעת האימון" }).click();
  await expect(page.locator("[data-required-guide]")).toContainText("עם מי");
  await form.getByRole("radio", { name: trainee.name }).click();
  await expect(form.getByLabel("תאריך")).toHaveValue(next[1]);
  await expect(form.getByLabel("שעה")).toHaveValue("10:00");
  await form.getByRole("radio", { name: "90", exact: true }).check();
  await auditState(page, "new workout panel"); await reflow(page, "new workout panel");
  await form.getByRole("button", { name: "קביעת האימון" }).click();
  await expect(panel(page)).toHaveCount(0);
  const id = sql(`select id from calendar_workouts where relationship_id='${relationshipId}' order by scheduled_at desc limit 1`);
  expect(row(id)).toBe(`planned coach 90 ${next[1]} 10:00`);
  await expect(page.locator("[data-entry]")).toHaveCount(1);
  await undo(page).getByRole("button", { name: "ביטול", exact: true }).click();
  await expect(page.locator("[data-entry]")).toHaveCount(0);
  expect(row(id)).toContain("cancelled");
});

test("an overlap says who is there, offers the next free time and may be booked anyway", async ({ page }) => {
  const { book, people } = await setup(page, 1);
  book(next[1], "10:00");
  await page.goto(`/coach/calendar?new=1&d=${next[1]}&rel=${people[0].rel}`);
  const form = panel(page).getByRole("form", { name: "אימון חדש" }), send = form.getByRole("button", { name: "קביעת האימון" });
  await expect(form.getByLabel("אימון", { exact: true })).toBeVisible();
  // What is booked here is with the coach, so nothing asks about it.
  await expect(form.getByRole("radio", { name: "אונליין" })).toHaveCount(0);
  const count = () => sql(`select count(*) from calendar_workouts where relationship_id='${people[0].rel}' and state='planned'`);
  await form.getByLabel("שעה").selectOption("10:30");
  await send.click();
  await expect(form.getByRole("alert")).toContainText("הזמן הזה תפוס אצלך");
  await expect(form.getByRole("alert")).toContainText("10:00–11:00");
  expect(count()).toBe("0");
  await auditState(page, "overlap"); await reflow(page, "overlap");
  await form.getByRole("button", { name: "לקבוע ב־11:00" }).click();
  await expect(panel(page)).toHaveCount(0);
  expect(sql(`select to_char(timezone('${TZ}',scheduled_at),'HH24:MI') from calendar_workouts where relationship_id='${people[0].rel}'`)).toBe("11:00");
  await page.goto(`/coach/calendar?new=1&d=${next[1]}&rel=${people[0].rel}`);
  await form.getByLabel("שעה").selectOption("10:15");
  await send.click();
  await form.getByRole("button", { name: "לקבוע בכל זאת" }).click();
  await expect(panel(page)).toHaveCount(0);
  expect(count()).toBe("2");
});

test("a workout is dragged to another hour and back again", async ({ page, isMobile }) => {
  const { book } = await setup(page);
  const id = book(next[1], "10:00");
  await page.goto(`/coach/calendar?view=day&w=${next[1]}`);
  await page.waitForLoadState("networkidle");
  const item = page.locator(`[data-entry="${id}"]`);
  const hour = Number.parseFloat(await page.locator(".tg").evaluate((e) => getComputedStyle(e).getPropertyValue("--hour"))); // an hour is lower on a phone
  const middle = async (): Promise<[number, number]> => { const b = (await item.boundingBox())!; return [b.x + b.width / 2, b.y + 12]; };
  // Enough room below, and above the bar at the bottom of a phone.
  await item.evaluate((e) => scrollTo(0, scrollY + e.getBoundingClientRect().top - 300));
  let [x, y] = await middle();
  if (isMobile) {
    const before = await page.evaluate(() => scrollY);
    await finger(page, [x, y], [x, y - 120], 0); // a flick over the item scrolls the page and moves nothing
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before);
    await page.waitForTimeout(600);
    expect(row(id)).toContain("10:00");
    await expect(panel(page)).toHaveCount(0);
    await item.evaluate((e) => scrollTo(0, scrollY + e.getBoundingClientRect().top - 300));
    [x, y] = await middle();
    await finger(page, [x, y], [x, y + hour * 2], 500);
  } else {
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + hour, { steps: 4 });
    await expect(page.locator(".cal-drag")).toContainText("11:00");
    await page.mouse.move(x, y + hour * 2, { steps: 4 }); await page.mouse.up();
  }
  await expect(undo(page)).toContainText("12:00");
  expect(row(id)).toBe(`planned coach 60 ${next[1]} 12:00`);
  await expect(panel(page)).toHaveCount(0); // letting go is not a press
  await undo(page).getByRole("button", { name: "ביטול", exact: true }).click();
  await expect(item).toContainText("10:00");
  expect(row(id)).toBe(`planned coach 60 ${next[1]} 10:00`);
});

test("in a week a workout is dragged to another day, a series asks what moves, and Escape gives up", async ({ page, isMobile }) => {
  const { book, relationshipId } = await setup(page);
  const id = book(next[1], "10:00"), first = book(next[2], "12:00"), second = book(addDaysIso(next[2], 7), "12:00");
  sql(`update calendar_workouts set series_id='${first}' where id in ('${first}','${second}')`);
  await page.goto(`/coach/calendar?view=week&w=${next[1]}`);
  await page.waitForLoadState("networkidle");
  const drag = async (entry: string, to: string, drop = true) => {
    // Near the edge of the screen the page moves under the finger, which is not what is checked here.
    if (isMobile) await page.locator(".cal-rows").evaluate((e) => e.scrollIntoView({ block: "center" }));
    const a = (await page.locator(`[data-entry="${entry}"]`).boundingBox())!, b = (await page.locator(`[data-drop="${to}"]`).last().boundingBox())!;
    const from: [number, number] = [a.x + a.width / 2, a.y + 10], end: [number, number] = [b.x + b.width / 2, isMobile ? b.y + b.height / 2 : a.y + 10];
    if (isMobile) return finger(page, from, end, 500);
    await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...end, { steps: 6 });
    if (!drop) await page.keyboard.press("Escape");
    await page.mouse.up();
  };
  if (!isMobile) { await drag(id, next[4], false); await expect(page.locator(".cal-drag")).toHaveCount(0); expect(row(id)).toContain(next[1]); }
  await drag(id, next[3]);
  await expect(undo(page)).toBeVisible();
  expect(row(id)).toBe(`planned coach 60 ${next[3]} 10:00`);
  await drag(first, next[4]);
  await expect(panel(page)).toContainText("האימון חוזר כל שבוע");
  await panel(page).getByRole("button", { name: "גם את כל הבאים" }).click();
  await expect(panel(page)).toHaveCount(0);
  await expect.poll(() => row(second)).toBe(`planned coach 60 ${addDaysIso(next[4], 7)} 12:00`);
  await undo(page).getByRole("button", { name: "ביטול", exact: true }).click();
  await expect.poll(() => sql(`select count(*) from calendar_workouts where relationship_id='${relationshipId}' and series_id is not null and to_char(timezone('${TZ}',scheduled_at),'D')='3'`)).toBe("2");
});

test("a missed workout is booked again, and a cancelled one comes back", async ({ page }) => {
  const { book, relationshipId } = await setup(page);
  const missed = book(day(-7), "09:00"), planned = book(next[2], "16:00");
  await page.goto(`/coach/calendar?view=day&w=${day(-7)}`);
  await page.locator(`[data-entry="${missed}"]`).click();
  await expect(panel(page)).toContainText("לא בוצע");
  await auditState(page, "missed workout"); await reflow(page, "missed workout");
  await panel(page).getByRole("button", { name: "לקבוע שוב" }).click();
  const form = panel(page).getByRole("form", { name: "אימון חדש" });
  await expect(form.getByLabel("שעה")).toHaveValue("09:00");
  await form.getByLabel("תאריך").fill(next[3]);
  await form.getByRole("button", { name: "קביעת האימון" }).click();
  await expect(panel(page)).toHaveCount(0);
  expect(sql(`select count(*) from calendar_workouts where relationship_id='${relationshipId}' and scheduled_at='${at(next[3], "09:00")}'`)).toBe("1");
  expect(row(missed)).toContain("planned"); // the history stays

  await page.goto(`/coach/calendar?view=day&w=${next[2]}`);
  const item = page.locator(`[data-entry="${planned}"]`);
  await item.click();
  await panel(page).getByRole("button", { name: "ביטול האימון" }).click();
  await expect(item).toHaveCount(0);
  await page.locator(".cal-filter button").click();
  await page.getByLabel("להציג גם אימונים שבוטלו").check();
  await auditState(page, "calendar filter"); await reflow(page, "calendar filter");
  await page.keyboard.press("Escape");
  await item.click();
  await panel(page).getByRole("button", { name: "החזרת האימון" }).click();
  await expect(panel(page)).toHaveCount(0);
  expect(row(planned)).toBe(`planned coach 60 ${next[2]} 16:00`);
});

test("the filter shows one person, and stays while the weeks change", async ({ page }) => {
  const { book, people } = await setup(page, 1);
  book(next[1], "10:00"); book(next[1], "12:00", "self"); const other = book(next[1], "14:00", "coach", people[0].rel); book(addDaysIso(next[1], 7), "15:00");
  await page.goto(`/coach/calendar?view=week&w=${next[1]}`);
  const items = page.locator("[data-entry]");
  await expect(items).toHaveCount(2);
  await page.locator(".cal-filter button").click();
  await page.getByLabel("של מי").selectOption({ label: people[0].name });
  await page.keyboard.press("Escape");
  await expect(items).toHaveCount(1);
  await expect(items).toHaveAttribute("data-entry", other);
  await page.getByRole("link", { name: "השבוע הבא" }).click();
  await expect(items).toHaveCount(0);
  await expect(page.locator(".cal-filter")).toContainText(people[0].name);
  await page.getByRole("button", { name: "ניקוי" }).click();
  await expect(items).toHaveCount(1);
});

test("a group stands among the other workouts of its day by the hour", async ({ page }) => {
  const { coach, book } = await setup(page);
  await rpc(coach.client, "create_group_session_v1", { p_id: randomUUID(), p_label: "קבוצת בוקר", p_scheduled_at: at(next[1], "09:00"), p_time_zone: TZ });
  for (const time of ["07:30", "11:00"]) book(next[1], time);
  await page.goto(`/coach/calendar?view=day&w=${next[1]}`);
  await expect(page.locator("[data-entry] small bdi")).toHaveText(["07:30", "09:00", "11:00"]);
});
