import { expect, test, type Page } from "./test";
import { reflow } from "../accessibility/check";
import { coachAndTrainee, login, sql } from "./fixtures";

// Only refused values are sent from the shared settings (catalog, booking policy, landing page), so other tests are not affected.
async function owner(page: Page, section: string) {
  const { coach } = await coachAndTrainee();
  sql(`insert into or_private.owner_grants(profile_id) values('${coach.id}') on conflict do nothing`);
  await login(page, coach);
  sql(`update auth.sessions set aal='aal2',factor_at=now() where user_id='${coach.id}'`);
  await page.goto(`/coach/settings/${section}`);
  return coach;
}
const guide = (page: Page) => page.locator("[data-required-guide]");

test("a refused landing page draft marks the field and keeps the text", async ({ page }) => {
  test.setTimeout(90000);
  await owner(page, "business");
  const rows = () => sql("select md5(string_agg(d::text,'')) from public.landing_drafts d"), before = rows();
  const s = page.locator("section[aria-labelledby=lp-t]");
  await s.locator("summary", { hasText: "עריכת דף הנחיתה" }).click();
  await s.locator("[name='about.body']").fill("טקסט ארוך שכתבתי עכשיו");
  const save = s.getByRole("button", { name: "שמירת טיוטה" });
  for (const [name, wrong, text] of [["contact.phone", "abc", "מספר עם ספרות"], ["contact.instagram", "@or", "בלי @"], ["plan0", "Premium 3", "אותיות קטנות"], ["object0", "x.jpg", "landing/"]]) {
    const field = s.locator(`[name="${name}"]`), was = await field.inputValue();
    await field.evaluate((e: HTMLInputElement) => { for (let d = e.closest("details"); d; d = d.parentElement!.closest("details")) d.open = true; });
    await field.fill(wrong);
    await save.click();
    await expect(guide(page)).toContainText(text);
    await expect(field).toBeFocused();
    await expect(field).toHaveValue(wrong);
    await expect(s.locator("[name='about.body']")).toHaveValue("טקסט ארוך שכתבתי עכשיו");
    await field.fill(was);
  }
  await s.locator("[name='order.about']").selectOption("1");
  await s.locator("[name='order.services']").selectOption("1");
  await save.click();
  await expect(guide(page)).toContainText("כבר נבחר");
  await expect(s.locator("[name='order.services']")).toHaveValue("1");
  await reflow(page, "refused landing draft");
  expect(rows()).toBe(before);
});

test("a refused booking policy marks the field and keeps the values", async ({ page }) => {
  test.setTimeout(90000);
  await owner(page, "booking");
  const before = sql("select count(*) from business_setting_versions");
  const s = page.locator("section[aria-labelledby=bk-t]");
  await s.locator("summary", { hasText: "עריכת טיוטת" }).click();
  await s.locator("[name=dates]").fill("2027-01-05\n5.1.2027");
  await s.getByRole("button", { name: "שמירת טיוטה לבדיקה" }).click();
  await expect(guide(page)).toContainText("5.1.2027");
  await expect(s.locator("[name=dates]")).toBeFocused();
  await expect(s.locator("[name=dates]")).toHaveValue("2027-01-05\n5.1.2027");
  await s.locator("[name=dates]").fill("2027-01-05");
  await s.locator("[name='personal.schedule']").selectOption("limited");
  await s.locator("details details summary").first().click();
  await s.locator("[name='personal.day0']").fill("12:00-08:00");
  // The field is inside a part that was closed again: it opens by itself.
  await s.locator("details details summary").first().click();
  await s.getByRole("button", { name: "שמירת טיוטה לבדיקה" }).click();
  await expect(s.locator("[name='personal.day0']")).toBeFocused();
  await expect(s.locator("[name=dates]")).toHaveValue("2027-01-05");
  await expect(s.locator("[name='personal.schedule']")).toHaveValue("limited");
  await reflow(page, "refused booking policy");
  expect(sql("select count(*) from business_setting_versions")).toBe(before);
});

test("a refused plan draft marks the field and keeps the values", async ({ page }) => {
  test.setTimeout(90000);
  await owner(page, "prices");
  const plans = () => sql("select count(*) from plan_versions"), before = plans();
  await page.locator("#catalog summary", { hasText: "יצירת מסלול" }).click();
  const f = page.locator("#catalog form").first();
  await f.locator("[name=title]").fill("מסלול קיץ");
  await f.locator("[name=code]").fill("summer_test");
  await f.locator("[name=price]").fill("450");
  await f.locator("[name=entitlements]").fill("{bad");
  await f.getByRole("button").click();
  await expect(f.locator("[name=entitlements]")).toBeFocused();
  await f.locator("[name=entitlements]").fill("{}");
  // Sessions do not belong to a basic plan. The database says so.
  await f.locator("[name=sessions]").fill("8");
  await f.getByRole("button").click();
  await expect(guide(page)).toContainText("אישי או קבוצתי");
  await expect(f.locator("[name=sessions]")).toBeFocused();
  await expect(f.locator("[name=title]")).toHaveValue("מסלול קיץ");
  await expect(f.locator("[name=price]")).toHaveValue("450");
  await reflow(page, "refused plan");
  expect(plans()).toBe(before);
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
