import { expect, type Page } from "@playwright/test";

/** Opens a closed section by its name, as the coach does. */
export async function unfold(page: Page, name: string | RegExp) {
  const box = page.locator("details.fold").filter({ has: page.locator("> summary", { hasText: name }) }).first();
  await expect(box).toBeAttached();
  if (!(await box.evaluate((d: HTMLDetailsElement) => d.open))) await box.locator("> summary").click();
  await expect(box).toHaveAttribute("open", "");
}
/** On a phone the exercise library is a sheet. */
export async function openLibrary(page: Page) {
  const add = page.getByRole("button", { name: "הוספת תרגיל", exact: true });
  if (await add.isVisible()) await add.click();
  await expect(page.locator(".pb-libl")).toBeVisible();
}
export async function closeLibrary(page: Page) {
  const sheet = page.locator(".pb-sheet");
  if (await sheet.count()) await sheet.getByRole("button", { name: /^(סיום|סגירה)/ }).click();
  await expect(sheet).toHaveCount(0);
}
export async function addExercise(page: Page, text?: string) {
  await openLibrary(page);
  await page.locator(".pb-libl button").filter({ hasText: text ?? "" }).first().click();
  await closeLibrary(page);
}
export const askPublish = (page: Page) => page.getByRole("button", { name: "פרסום", exact: true }).click();
/** Both steps: "publish", then the version, with nobody or with one client. */
export async function publish(page: Page, version: number, client?: string | { label: string }) {
  await askPublish(page);
  if (client) await page.locator("#assign").selectOption(client);
  await page.getByRole("button", { name: `פרסום גרסה ${version}`, exact: true }).click();
}
