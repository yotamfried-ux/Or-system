import { randomUUID } from "node:crypto";
import { coachAndTrainee, login, rpc, sql, TZ, workoutToday } from "./fixtures";
import { member } from "./progress-fixtures";
import { expect, test, type Page } from "./test";

/** What can be pressed and is lower than a finger needs. A tick or a number is pressed on its whole label; the links of the footer
 *  and an address inside someone's message are read as text. */
const low = (page: Page) => page.evaluate(() => {
  document.querySelectorAll("main details").forEach((x) => { (x as HTMLDetailsElement).open = true; });
  return [...document.querySelectorAll<HTMLElement>("main :is(a[href],button,summary,select,textarea,input:not([type=hidden]))")]
    .filter((x) => x.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !x.closest(".sr-only,.chat__msg,[inert]") && !x.classList.contains("sr-only"))
    .map((x) => ({ x, on: (x.matches("input,textarea") && (x as HTMLInputElement).labels?.[0]?.contains(x) ? (x as HTMLInputElement).labels![0] : x).getBoundingClientRect() }))
    .filter(({ on }) => on.width > 1 && on.height > 1 && on.height < 43.5)
    .map(({ x, on }) => `${Math.round(on.width)}x${Math.round(on.height)} ${(x.getAttribute("aria-label") ?? x.textContent ?? "").trim().slice(0, 60)}`);
});

test("every link and button is high enough for a finger", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee();
  const { calendarId: workoutId } = await workoutToday(coach, rel);
  member(rel, 20);
  await rpc(trainee.client, "open_workout_v1", { p_calendar_workout_id: workoutId });
  sql(`insert into pain_reports(id,relationship_id,operation_id,notes,calendar_workout_id) values('${randomUUID()}','${rel}',gen_random_uuid(),'כאב בכתף','${workoutId}')`);
  // Always on a phone, whichever screen the run itself is for.
  const phone = async () => (await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "he-IL", timezoneId: TZ })).newPage();
  const page = await phone();
  await login(page, coach);
  const found: Record<string, string[]> = {};
  for (const path of ["/coach", "/coach?show=today", "/coach/clients", `/coach/clients/${rel}`, `/coach/clients/${rel}?tab=training`, `/coach/clients/${rel}?tab=membership`, "/coach/reports", "/coach/calendar", `/coach/calendar?item=${workoutId}`, "/coach/programs", "/coach/programs/exercises", "/coach/settings/privacy", "/coach/account", "/coach/messages"]) {
    await page.goto(path);
    await expect(page.locator("main h1").first()).toBeAttached();
    const bad = await low(page);
    if (bad.length) found[path.replace(rel, "…").replace(workoutId, "…")] = bad;
  }
  const hers = await phone();
  sql(`insert into trainee_preferences(relationship_id,welcome_seen,tour_seen) values('${rel}',true,true) on conflict(relationship_id) do update set welcome_seen=true,tour_seen=true`);
  await login(hers, trainee);
  for (const path of ["/app", "/app/program", "/app/progress", "/app/progress?part=measure", "/app/messages", "/app/account"]) {
    await hers.goto(path);
    await expect(hers.locator("main h1").first()).toBeAttached();
    const bad = await low(hers);
    if (bad.length) found[path] = bad;
  }
  await page.context().close(); await hers.context().close();
  expect(found).toEqual({});
});
