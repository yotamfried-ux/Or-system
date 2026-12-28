import { auditState, reflow } from "../accessibility/check";
import { coachAndTrainee, login, sql } from "./fixtures";
import { expect, test, type Page } from "./test";

const back = (page: Page) => page.getByRole("link", { name: "חזרה", exact: true });
/** On the right of the title, as black, a little smaller, and large enough for a finger. */
async function beside(page: Page, where: string) {
  const arrow = back(page), title = page.getByRole("heading", { level: 1 });
  await expect(arrow, where).toHaveCount(1);
  const [a, t, drawn] = [await arrow.boundingBox(), await title.boundingBox(), await arrow.locator("svg").boundingBox()];
  expect(a!.width, where).toBeGreaterThanOrEqual(44);
  expect(a!.height, where).toBeGreaterThanOrEqual(44);
  expect(drawn!.x, where).toBeGreaterThanOrEqual(t!.x + t!.width);
  const type = await title.evaluate((e) => ({ size: parseFloat(getComputedStyle(e).fontSize), color: getComputedStyle(e).color }));
  expect(drawn!.height, where).toBeLessThan(type.size);
  expect(drawn!.height, where).toBeGreaterThan(type.size * .6);
  expect(await arrow.evaluate((e) => getComputedStyle(e).color), where).toBe(type.color);
}

test("every settings page and every page behind another has the way back beside its title", async ({ page }) => {
  test.setTimeout(180000);
  const { coach, relationshipId: id } = await coachAndTrainee();
  sql(`insert into or_private.owner_grants(profile_id) values('${coach.id}') on conflict do nothing`);
  await login(page, coach);
  const parents: [string, string][] = [...["hours", "moves", "closed", "reminders", "tracking", "training", "prices", "leads", "privacy"].map((x): [string, string] => [`/coach/settings/${x}`, "/coach/settings"]),
    ["/coach/account", "/coach/settings"], [`/coach/clients/${id}`, "/coach/clients"], [`/coach/messages/${id}`, "/coach/messages"], [`/coach/programs/for/${id}`, "/coach/programs"]];
  for (const [path, parent] of parents) {
    await page.goto(path);
    await beside(page, path);
    await expect(back(page), path).toHaveAttribute("href", parent);
  }
  await page.goto("/coach/settings/closed");
  await reflow(page, "a settings page");
  await auditState(page, "a settings page");
});

test("the arrow leads to the page before, as it was left, and from a direct link to the parent page", async ({ page, context }) => {
  test.setTimeout(120000);
  const { coach, relationshipId: id } = await coachAndTrainee();
  sql(`insert into or_private.owner_grants(profile_id) values('${coach.id}') on conflict do nothing`);
  await login(page, coach);
  // From the list of settings.
  await page.goto("/coach/settings");
  await page.getByRole("link", { name: /שעות עבודה/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "שעות עבודה" })).toBeVisible();
  await back(page).press("Enter");
  await expect(page).toHaveURL(/\/coach\/settings$/);
  // From another page than the parent, past the tabs that were opened on the way.
  await page.goto("/coach/messages/" + id);
  await page.getByRole("link", { name: "לפרופיל" }).click();
  await page.getByRole("navigation", { name: "אזורי הפרופיל" }).getByRole("link", { name: "התקדמות" }).click();
  await expect(page).toHaveURL(/tab=tracking/);
  await page.getByRole("link", { name: "התזכורות של כולם" }).click();
  await expect(page).toHaveURL(/\/coach\/settings\/reminders$/);
  await back(page).click();
  await expect(page).toHaveURL(new RegExp(`/coach/clients/${id}\\?tab=tracking`));
  await back(page).click();
  await expect(page).toHaveURL(new RegExp(`/coach/messages/${id}$`));
  // Opened directly.
  const fresh = await context.newPage();
  await fresh.goto("/coach/settings/closed");
  await back(fresh).click();
  await expect(fresh).toHaveURL(/\/coach\/settings$/);
  await fresh.close();
  // A browser that does not tell what was open before.
  const plain = await context.newPage();
  await plain.addInitScript(() => Object.defineProperty(window, "navigation", { value: undefined }));
  await plain.goto("/coach/reports");
  await plain.goto("/coach/settings/closed");
  await back(plain).click();
  await expect(plain).toHaveURL(/\/coach\/settings$/);
});

test("the trainee's pages have the same way back", async ({ page }) => {
  const { trainee } = await coachAndTrainee();
  await login(page, trainee);
  await page.goto("/app/progress");
  for (const path of ["/app/account/privacy", "/app/account/health"]) {
    await page.goto(path);
    await beside(page, path);
    await back(page).click();
    await expect(page).toHaveURL(/\/app\/progress$/);
  }
});
