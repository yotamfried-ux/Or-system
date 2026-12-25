import { expect, test, type Page } from "./test";
import { reflow } from "../accessibility/check";
import { coachAndTrainee, login, sql } from "./fixtures";

// Only refused values are sent from the shared settings (working hours), so other tests are not affected.
async function owner(page: Page, section: string) {
  const { coach } = await coachAndTrainee();
  sql(`insert into or_private.owner_grants(profile_id) values('${coach.id}') on conflict do nothing`);
  await login(page, coach);
  sql(`update auth.sessions set aal='aal2',factor_at=now() where user_id='${coach.id}'`);
  await page.goto(`/coach/settings/${section}`);
  return coach;
}
const guide = (page: Page) => page.locator("[data-required-guide]");

test("refused working hours say why, keep what was chosen and store nothing", async ({ page }) => {
  await owner(page, "hours");
  const before = sql("select count(*) from business_setting_versions");
  await page.getByRole("button", { name: /^שבת/ }).click();
  const form = page.getByRole("form", { name: "שעות ביום שבת" });
  await form.getByRole("button", { name: "הוספה" }).click();
  await expect(guide(page)).toContainText("משעה");
  await expect(form.getByLabel("משעה")).toBeFocused();
  await form.getByLabel("משעה").selectOption("12:00");
  await form.getByLabel("עד שעה").selectOption("08:00");
  await form.getByRole("button", { name: "הוספה" }).click();
  await expect(page.locator(".bs-edit").getByRole("alert")).toContainText("אחרי שעת ההתחלה");
  await expect(form.getByLabel("משעה")).toHaveValue("12:00");
  await expect(form.getByLabel("עד שעה")).toHaveValue("08:00");
  await reflow(page, "refused working hours");
  expect(sql("select count(*) from business_setting_versions")).toBe(before);
});

test("closing days without a date, or with days that have passed, leads to the field and stores nothing", async ({ page }) => {
  await owner(page, "closed");
  const before = sql("select count(*) from business_setting_versions");
  const form = page.getByRole("form", { name: "סגירת ימים" }), from = form.getByLabel("מתאריך");
  await form.getByRole("button", { name: "סגירת הימים" }).click();
  await expect(guide(page)).toContainText("מתאריך");
  await expect(from).toBeFocused();
  await from.fill("2020-01-01");
  await form.getByRole("button", { name: "סגירת הימים" }).click();
  await expect(guide(page)).toContainText("או אחריו");
  await expect(from).toHaveValue("2020-01-01");
  await reflow(page, "refused closed days");
  expect(sql("select count(*) from business_setting_versions")).toBe(before);
});

test("refused training defaults mark the field and keep the values; a good value is saved", async ({ page }) => {
  await owner(page, "training");
  const s = page.locator("#training"), save = s.getByRole("button", { name: "שמירת ברירות מחדל" });
  const max = await s.locator("[name=rep_max]").inputValue();
  await s.locator("[name=rep_min]").fill(String(Number(max) + 1));
  await save.click();
  await expect(guide(page)).toContainText("גדול מהמינימום");
  await expect(s.locator("[name=rep_max]")).toBeFocused();
  await expect(s.locator("[name=rep_min]")).toHaveValue(String(Number(max) + 1));
  await s.locator("[name=rep_min]").fill("5");
  await save.click();
  await expect(s.getByRole("status")).toHaveText("ההגדרות נשמרו.");
  await page.reload();
  await expect(s.locator("[name=rep_min]")).toHaveValue("5");
});
