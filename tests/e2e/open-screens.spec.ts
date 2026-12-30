import type { Browser } from "@playwright/test";
import { auditState, reflow } from "../accessibility/check";
import { addDaysIso, localDate } from "../../src/lib/dates";
import { coachAndTrainee, login, sql, TZ, type Account } from "./fixtures";
import { member } from "./progress-fixtures";
import { expect, test, type Page } from "./test";

// What one side saves appears on the screen that the other side already has open. Nobody reloads and nobody presses anything.
// A change is asked for every two seconds. The rest is time for a busy test machine.
const SOON = 8_000;
const skipTour = (rel: string) => sql(`insert into trainee_preferences(relationship_id,welcome_seen,tour_seen) values('${rel}',true,true) on conflict(relationship_id) do update set welcome_seen=true,tour_seen=true`);

async function second(browser: Browser, who: Account) {
  const { viewport, isMobile, hasTouch, userAgent, deviceScaleFactor, baseURL } = test.info().project.use;
  const page = await (await browser.newContext({ viewport, isMobile, hasTouch, userAgent, deviceScaleFactor, baseURL, locale: "he-IL", timezoneId: TZ })).newPage();
  await login(page, who);
  return page;
}
/** Marks the page: the mark is gone if the browser loaded it again. */
const stay = (page: Page) => page.evaluate(() => { (window as { here?: boolean }).here = true; });
const stayed = (page: Page) => page.evaluate(() => (window as { here?: boolean }).here === true);

test("the first measurement of someone who just joined appears on every open screen of the coach", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee();
  member(rel, 20); skipTour(rel);
  await login(page, coach);
  const open = [page, await page.context().newPage(), await page.context().newPage()];
  const [home, progress, card] = open;
  await home.goto("/coach"); await progress.goto("/coach/progress"); await card.goto(`/coach/clients/${rel}?tab=progress`);
  await expect(home.getByRole("heading", { name: "מדידות חדשות" })).toHaveCount(0);
  await expect(progress.locator(".cpv-top")).toContainText("עוד לא נרשם");
  await Promise.all(open.map(stay));

  const hers = await second(browser, trainee);
  await hers.goto("/app/progress?part=measure&all=1");
  const value = hers.locator("#ms-value");
  await value.fill("80"); await value.press("Enter");
  await expect(home.locator(".ct-new")).toContainText("80 ק״ג", { timeout: SOON });
  await expect(hers.getByRole("heading", { name: "חזה" })).toBeVisible();
  await hers.getByRole("button", { name: "דילוג" }).click();
  await expect(hers.getByRole("heading", { name: "מותן" })).toBeVisible();
  await value.fill("50"); await value.press("Enter");

  await expect(home.locator(".ct-new")).toContainText("50 ס״מ", { timeout: SOON });
  await expect(progress.locator(".cpv-top")).toContainText("80", { timeout: SOON });
  await expect(progress.locator(".pgr-new")).toContainText("מדידה חדשה");
  await expect(card.locator("main")).toContainText("80", { timeout: SOON });
  expect(await Promise.all(open.map(stayed))).toEqual([true, true, true]);
  await auditState(home, "/coach with a new measurement"); await reflow(home, "/coach with a new measurement");
  if (process.env.BOTH_SHOTS) await home.screenshot({ path: `${process.env.BOTH_SHOTS}/${test.info().project.name}-home-measured.png`, fullPage: true });
  await home.locator(".ct-new li a").click();
  await expect(home).toHaveURL(new RegExp(`/coach/progress\\?c=${rel}`));
  await hers.context().close();
});

test("a pain report, a new workout and a cancelled one reach the open screen of the other side", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee();
  member(rel, 20); skipTour(rel);
  await login(page, coach);
  const hers = await second(browser, trainee);
  await page.goto("/coach?show=care"); await hers.goto("/app");
  await Promise.all([stay(page), stay(hers)]);
  const as = (who: Account, statement: string) => sql(`begin; select set_config('request.jwt.claims','{"sub":"${who.id}"}',true); ${statement}; commit`);

  as(trainee, `insert into pain_reports(relationship_id,operation_id,notes) values('${rel}',gen_random_uuid(),'כאב בברך'); select or_private.notify('${coach.id}','${rel}','pain_reported','pain:x')`);
  await expect(page.locator("#queue")).toContainText("כאב", { timeout: SOON });

  as(coach, `insert into calendar_workouts(id,relationship_id,scheduled_at,time_zone,state,kind) values(gen_random_uuid(),'${rel}',(or_private.today()+1+time '10:00') at time zone 'Asia/Jerusalem','Asia/Jerusalem','planned','coach')`);
  await expect(hers.locator("main")).toContainText("10:00", { timeout: SOON });
  // The calendar of the coach hears of a workout that the trainee moved or cancelled.
  await page.goto(`/coach/calendar?date=${addDaysIso(localDate(new Date()), 1)}`); await stay(page);
  const planned = page.locator("main").getByText("10:00");
  // On a computer the same hour also stands at the side of the day.
  const ruler = test.info().project.name === "mobile" ? 0 : 1;
  await expect(planned).toHaveCount(1 + ruler);
  as(trainee, `update calendar_workouts set state='cancelled',revision=revision+1 where relationship_id='${rel}'`);
  await expect(planned).toHaveCount(ruler, { timeout: SOON });
  expect([await stayed(page), await stayed(hers)]).toEqual([true, true]);
  await hers.context().close();
});

test("what is being typed is never replaced, and a small line offers the news", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee();
  member(rel, 20); skipTour(rel);
  await login(page, coach);
  const hers = await second(browser, trainee);
  await hers.goto("/app/progress?part=measure&all=1"); await stay(hers);
  const weight = hers.locator("#ms-value");
  await weight.fill("71");
  sql(`begin; select set_config('request.jwt.claims','{"sub":"${coach.id}"}',true); update coach_trainees set id=id where id='${rel}'; commit`);
  const line = hers.locator(".news-bar");
  await expect(line).toBeVisible({ timeout: SOON });
  await expect(weight).toHaveValue("71");
  await auditState(hers, "measuring with news"); await reflow(hers, "measuring with news");
  if (process.env.BOTH_SHOTS) await hers.screenshot({ path: `${process.env.BOTH_SHOTS}/${test.info().project.name}-news.png` });
  await line.getByRole("button", { name: "להציג" }).click();
  await expect(line).toHaveCount(0);
  await expect(weight).toHaveValue("71");
  expect(await stayed(hers)).toBe(true);
  await hers.context().close();
});

test("going back shows what is true now, not what was there before", async ({ page }) => {
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee();
  member(rel, 20);
  await login(page, coach);
  await page.goto("/coach/progress");
  await expect(page.locator(".cpv-top")).toContainText("עוד לא נרשם");
  await page.getByRole("link", { name: "לכרטיס המלא" }).click();
  await expect(page).toHaveURL(new RegExp(`/coach/clients/${rel}`));
  await page.route("**/api/v1/messages", (r) => r.abort());
  sql(`begin; select set_config('request.jwt.claims','{"sub":"${trainee.id}"}',true); insert into progress_metrics(relationship_id,measured_on,weight_kg) values('${rel}',or_private.today(),80); commit`);
  await page.unroute("**/api/v1/messages");
  await page.goBack();
  await expect(page.locator(".cpv-top")).toContainText("80", { timeout: SOON });
});
