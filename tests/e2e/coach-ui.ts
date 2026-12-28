import { expect, type Page } from "@playwright/test";

/** Opens a closed section by its name, as the coach does. */
export async function unfold(page: Page, name: string | RegExp) {
  const box = page.locator("details.fold").filter({ has: page.locator("> summary", { hasText: name }) }).first();
  await expect(box).toBeAttached();
  if (!(await box.evaluate((d: HTMLDetailsElement) => d.open))) await box.locator("> summary").click();
  await expect(box).toHaveAttribute("open", "");
}
/** Starts a draft for one trainee from one of the three starting points. */
export async function startFor(page: Page, relationshipId: string, from: RegExp) {
  await page.goto(`/coach/programs/for/${relationshipId}`);
  await page.getByRole("radio", { name: from }).check();
  if (from.test("מתוכנית חדשה")) { await page.getByRole("radio", { name: "בלי חלוקה קבועה" }).check(); while (!(await page.getByRole("button", { name: "אימון אחד פחות" }).isDisabled())) await page.getByRole("button", { name: "אימון אחד פחות" }).click(); }
  await page.getByRole("button", { name: "המשך לתרגילים" }).click();
  await expect(page.locator(".pp-board")).toBeVisible();
}
/** The add button of the workout on a computer, or the one at the bottom of a phone. */
export const openPicker = async (page: Page) => { await page.locator("button:visible", { hasText: "הוספת תרגילים" }).first().click(); await expect(page.locator(".pp-list")).toHaveAttribute("aria-busy", "false"); };
export async function addExercises(page: Page, names: string[], how: string | RegExp = /^הוספת /) {
  await openPicker(page);
  for (const name of names) {
    await page.locator("#pp-q").fill(name);
    await page.locator(".pp-list .pp-ck").and(page.getByRole("checkbox", { name })).first().check();
  }
  await page.locator(".pp-foot").getByRole("button", { name: how }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
export const saved = (page: Page) => expect(page.locator(".pp-head .status-line")).toHaveText("הטיוטה נשמרת לבד");
export const askSend = (page: Page) => page.locator("button:visible", { hasText: "סיום ושליחה" }).click();
export async function send(page: Page) {
  await askSend(page);
  await page.getByRole("dialog").getByRole("button", { name: /^שליחה ל/ }).click();
  await expect(page.getByRole("heading", { name: /^התוכנית של .+ מוכנה$/ })).toBeVisible();
}
