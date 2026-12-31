import { audit } from "../devices/checks.mjs";
import { coachAndTrainee, login, sql, type Account } from "./fixtures";
import { member } from "./progress-fixtures";
import { expect, test, type Page } from "./test";

// The iPhone gives a date field the width of its text, however narrow its place is. Here the text of the date is made as wide,
// and then no field may leave its place, lie over another one, or be too low for a finger. Everything that folds is opened first.
const WIDE = "input::-webkit-datetime-edit { min-width: 210px !important; }";
async function fields(page: Page, path: string, open?: (p: Page) => Promise<void>) {
  await page.goto(path); await open?.(page);
  await page.addStyleTag({ content: WIDE });
  await page.evaluate(() => { for (const d of document.querySelectorAll<HTMLDetailsElement>("main details")) d.open = true; });
  const seen = await page.locator("select, input[type=date], input[type=time], input[type=month]").evaluateAll((all) => all.filter((e) => e.checkVisibility()).length);
  const faults = (await page.evaluate(audit)).filter((f: string) => /field/.test(f));
  expect.soft(faults, path).toEqual([]);
  // The phone's own drawing is off everywhere: it is what ignores the height and the width.
  expect.soft(await page.locator("select, input[type=date], input[type=time], input[type=month]").evaluateAll((all) => all.filter((e) => getComputedStyle(e).appearance !== "none").map((e) => e.id || e.outerHTML.slice(0, 80))), path).toEqual([]);
  if (process.env.BOTH_SHOTS) await page.screenshot({ path: `${process.env.BOTH_SHOTS}/${test.info().project.name}-fields-${path.replace(/[0-9a-f-]{36}/g, "id").replace(/[^a-z0-9]+/gi, "-")}.png`, fullPage: !open });
  return seen;
}
const own = (coach: Account) => sql(`insert into or_private.owner_grants(profile_id) values('${coach.id}') on conflict do nothing`);

test("dates and lists stay in their places on every screen of the coach", async ({ page }) => {
  test.setTimeout(180_000);
  const { coach, relationshipId: rel } = await coachAndTrainee();
  member(rel, 20); own(coach);
  await login(page, coach);
  let seen = await fields(page, `/coach/calendar?rel=${rel}`, async (p) => { await expect(p.getByRole("dialog").locator("input[type=date]")).toBeVisible(); });
  expect(seen).toBeGreaterThan(1);
  for (const path of ["/coach/clients", `/coach/clients/${rel}?tab=membership`, `/coach/clients/${rel}?tab=tracking`, `/coach/clients/${rel}?tab=training`, "/coach/progress", "/coach/reports", "/coach/reports?period=custom", "/coach/reports?view=payments",
    ...["hours", "moves", "closed", "reminders", "tracking", "training", "prices", "leads", "privacy"].map((s) => `/coach/settings/${s}`), "/coach/programs/exercises", `/coach/programs/for/${rel}`, "/coach/account"])
    seen += await fields(page, path);
  // The hour and the day of the questionnaire are there once it is sent.
  seen += await fields(page, "/coach/settings/tracking", async (p) => { await p.getByRole("switch", { name: /לשלוח שאלון קבוע/ }).click(); await expect(p.locator("input[type=time]").first()).toBeVisible(); });
  expect(seen).toBeGreaterThan(12);
});

test("dates and lists stay in their places on every screen of the trainee", async ({ page }) => {
  test.setTimeout(120_000);
  const { trainee, relationshipId: rel } = await coachAndTrainee();
  member(rel, 20);
  sql(`insert into trainee_preferences(relationship_id,welcome_seen,tour_seen) values('${rel}',true,true) on conflict(relationship_id) do update set welcome_seen=true,tour_seen=true`);
  await login(page, trainee);
  let seen = 0;
  for (const path of ["/app", "/app/program", "/app/groups", "/app/progress", "/app/progress?part=entry", "/app/progress?part=measure&all=1", "/app/progress?part=photos", "/app/account"]) seen += await fields(page, path);
  expect(seen).toBeGreaterThan(0);
});
