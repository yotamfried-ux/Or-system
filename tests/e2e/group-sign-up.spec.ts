import { randomUUID } from "node:crypto";
import type { Browser } from "@playwright/test";
import { expect, test, type Page } from "./test";
import { coachAndTrainee, extraRoster, login, sql, TZ, type Account } from "./fixtures";
import { auditState, reflow } from "../accessibility/check";
import { addDaysIso, localDate } from "../../src/lib/dates";

// Group workouts that trainees sign up for: a place, a request, the waiting list and an offered place.
const day = (n: number) => addDaysIso(localDate(new Date()), n);
const dialog = (page: Page) => page.getByRole("dialog");
const card = (page: Page, name: string) => page.locator(".grp__card").filter({ hasText: name });
const state = (group: string, rel: string) => sql(`select or_private.group_state('${group}','${rel}')`);
/** A coach, and a trainee whose membership is active. */
async function pair(tier: "group" | "basic") {
  const both = await coachAndTrainee({ tier });
  sql(`insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months)
    select '${both.relationshipId}','${tier}',or_private.today()-1,or_private.today()+80,3 where not exists(select from memberships where relationship_id='${both.relationshipId}' and status='active')`);
  return both;
}
async function other(browser: Browser, baseURL: string | undefined, who: Account) {
  const context = await browser.newContext({ baseURL, locale: "he-IL", timezoneId: TZ, viewport: { width: 390, height: 844 } });
  const page = await context.newPage(); await login(page, who); return page;
}
function group(coach: Account, label: string, days: number, signUp: "open" | "approval", places: number) {
  const id = randomUUID();
  sql(`insert into group_sessions(id,coach_id,label,scheduled_at,time_zone,sign_up,capacity) values('${id}','${coach.id}','${label}',timezone('${TZ}',date '${day(days)}'+time '18:00'),'${TZ}','${signUp}',${places})`);
  return id;
}
/** Somebody who has the place already. */
function fill(id: string, rel: string) {
  const workout = randomUUID();
  sql(`insert into calendar_workouts(id,relationship_id,scheduled_at,time_zone,kind) select '${workout}','${rel}',scheduled_at,time_zone,'coach' from group_sessions where id='${id}';
    insert into group_session_participants(group_session_id,relationship_id,calendar_workout_id,request_id) values('${id}','${rel}','${workout}','${randomUUID()}')`);
  return () => sql(`update group_session_participants set removed_at=now() where calendar_workout_id='${workout}'; update calendar_workouts set state='cancelled',revision=revision+1 where id='${workout}'`);
}

test("the coach opens a group workout, a trainee joins at once, leaves, and both see it", async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const { coach, trainee, relationshipId } = await pair("group");
  await login(page, coach);
  await page.goto(`/coach/calendar?view=day&w=${day(6)}`);
  await page.getByRole("button", { name: "אימון חדש" }).first().click();
  const form = dialog(page).getByRole("form", { name: "אימון חדש" });
  await form.getByRole("radio", { name: "לקבוצה" }).check();
  await form.getByLabel("שם הקבוצה").fill("כוח בבוקר");
  await form.getByLabel("שעה").selectOption("18:00");
  await form.getByRole("radio", { name: "פתוחה" }).check();
  await form.getByLabel("כמה מקומות יש").fill("4");
  await auditState(page, "new group workout"); await reflow(page, "new group workout");
  await form.getByRole("button", { name: "קביעת האימון" }).click();
  await expect(dialog(page)).toHaveCount(0);
  const id = sql(`select id from group_sessions where coach_id='${coach.id}'`);
  expect(sql(`select sign_up||' '||capacity from group_sessions where id='${id}'`)).toBe("open 4");

  const hers = await other(browser, baseURL, trainee);
  try {
    await hers.goto("/app/groups");
    await expect(card(hers, "כוח בבוקר")).toContainText("נשארו 4 מקומות");
    await auditState(hers, "group workouts"); await reflow(hers, "group workouts");
    const join = card(hers, "כוח בבוקר").getByRole("button", { name: "הצטרפות" });
    await join.click();
    await auditState(hers, "joining a group workout");
    await hers.keyboard.press("Escape");
    await expect(join).toBeFocused();
    expect(state(id, relationshipId)).toBe("");
    await join.click();
    await dialog(hers).getByRole("button", { name: "הצטרפות" }).click();
    await expect(card(hers, "כוח בבוקר").getByRole("status")).toContainText("נרשמת לאימון.");
    await expect(card(hers, "כוח בבוקר").getByRole("heading")).toBeFocused();
    await expect(card(hers, "כוח בבוקר")).toContainText("נשארו 3 מקומות");
    expect(state(id, relationshipId)).toBe("in");
    await auditState(hers, "signed up");

    await page.goto(`/coach/calendar?w=${day(6)}&group=${id}`);
    await expect(dialog(page)).toContainText("1 מתוך 4");
    await expect(dialog(page)).toContainText(trainee.name);

    await card(hers, "כוח בבוקר").getByRole("button", { name: "יציאה מהאימון" }).click();
    await expect(dialog(hers)).not.toContainText("תנכה");
    await dialog(hers).getByRole("button", { name: "יציאה מהאימון" }).click();
    await expect(card(hers, "כוח בבוקר").getByRole("status")).toContainText("יצאת מהאימון.");
    await expect(card(hers, "כוח בבוקר").getByRole("button", { name: "הצטרפות" })).toBeVisible();
    expect(state(id, relationshipId)).toBe("");
  } finally { await hers.context().close(); }
});

test("a full workout has a waiting list, and a place that opens is held for the first in line", async ({ page }) => {
  const { coach, trainee, relationshipId } = await pair("group");
  const [first] = extraRoster(coach, 1), id = group(coach, "רגליים וליבה", 6, "open", 1), leaves = fill(id, first.rel);
  await login(page, trainee);
  await page.goto("/app/groups");
  const c = card(page, "רגליים וליבה");
  await expect(c).toContainText("אין מקום פנוי");
  await expect(page.locator("main")).not.toContainText(first.name);
  await c.getByRole("button", { name: "לרשימת ההמתנה" }).click();
  await dialog(page).getByRole("button", { name: "כניסה לרשימה" }).click();
  await expect(c).toContainText("ברשימת המתנה, מקום 1");
  expect(state(id, relationshipId)).toBe("waiting");
  await auditState(page, "waiting list");

  leaves();
  await page.reload();
  await expect(c).toContainText("התפנה מקום");
  await expect(c).toContainText("המקום שמור לך עד");
  await auditState(page, "an offered place"); await reflow(page, "an offered place");
  await c.getByRole("button", { name: "לקחת את המקום" }).click();
  await expect(c.getByRole("status")).toContainText("נרשמת לאימון.");
  expect(state(id, relationshipId)).toBe("in");

  // An offer that ran out while the page was open is refused, and says why.
  const late = group(coach, "גב", 7, "open", 1), goes = fill(late, first.rel);
  await page.reload();
  await card(page, "גב").getByRole("button", { name: "לרשימת ההמתנה" }).click();
  await dialog(page).getByRole("button", { name: "כניסה לרשימה" }).click();
  await expect(card(page, "גב")).toContainText("מקום 1");
  goes(); await page.reload();
  await expect(card(page, "גב").getByRole("button", { name: "לקחת את המקום" })).toBeVisible();
  sql(`update or_private.group_requests set offer_until=now()-interval '1 second' where group_session_id='${late}'`);
  await card(page, "גב").getByRole("button", { name: "לקחת את המקום" }).click();
  await expect(card(page, "גב").getByRole("alert")).toContainText("עבר הלאה");
});

test("where the coach approves each one, a request waits for her answer, and a no can be taken back", async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const { coach, trainee, relationshipId } = await pair("group");
  const id = group(coach, "קבוצת ערב", 6, "approval", 2);
  await login(page, coach);
  const hers = await other(browser, baseURL, trainee);
  try {
    await hers.goto("/app/groups");
    await card(hers, "קבוצת ערב").getByRole("button", { name: "הצטרפות" }).click();
    await dialog(hers).getByRole("button", { name: "שליחת בקשה" }).click();
    await expect(card(hers, "קבוצת ערב")).toContainText("מחכה לאישור של אור");

    await page.goto("/coach");
    await page.getByRole("link", { name: /לאישור/ }).first().click();
    await expect(dialog(page)).toContainText("ביקשה להצטרף");
    await auditState(page, "a request to join"); await reflow(page, "a request to join");
    await dialog(page).getByRole("button", { name: `לא לאשר · ${trainee.name}` }).click();
    await expect(dialog(page).getByRole("status").first()).toContainText("לא אושרה");
    expect(state(id, relationshipId)).toBe("");
    await dialog(page).getByRole("button", { name: "החזרה" }).click();
    await dialog(page).getByRole("button", { name: `אישור · ${trainee.name}` }).click();
    await expect(dialog(page)).toContainText("1 מתוך 2");
    expect(state(id, relationshipId)).toBe("in");
    await hers.reload();
    await expect(card(hers, "קבוצת ערב")).toContainText("נרשמת");

    await dialog(page).getByRole("button", { name: "הרשמה ומקומות" }).click();
    await dialog(page).getByLabel("כמה מקומות יש").fill("5");
    await dialog(page).getByRole("radio", { name: "פתוחה" }).check();
    await auditState(page, "sign-up of a group workout"); await reflow(page, "sign-up of a group workout");
    await dialog(page).getByRole("button", { name: "שמירה" }).click();
    await expect(dialog(page)).toContainText("1 מתוך 5");
    expect(sql(`select sign_up||' '||capacity from group_sessions where id='${id}'`)).toBe("open 5");
  } finally { await hers.context().close(); }
});

test("without a group membership there is nothing to join", async ({ page }) => {
  const { coach, trainee } = await pair("basic");
  group(coach, "קבוצה סמויה", 6, "open", 5);
  await login(page, trainee);
  await page.goto("/app/groups");
  await expect(page.locator("main")).toContainText("אין כרגע אימונים פתוחים להרשמה");
  await expect(page.locator("main")).not.toContainText("קבוצה סמויה");
  await auditState(page, "no group workouts");
});
