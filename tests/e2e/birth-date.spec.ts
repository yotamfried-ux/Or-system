import { auditState, reflow } from "../accessibility/check";
import { coachAndTrainee, login, sql } from "./fixtures";
import { expect, test } from "./test";

test("a birth date can be typed in one go or picked with the keyboard", async ({ page }, info) => {
  const { trainee, relationshipId } = await coachAndTrainee({ onboarded: false });
  await login(page, trainee);
  await page.goto("/onboarding");
  const field = page.locator("#ob-birth_date"), help = page.locator("#ob-birth_date-help");
  await field.click();
  await field.pressSequentially("31021995");
  await expect(field).toHaveValue("31/02/1995");
  await expect(help).toContainText("אין תאריך כזה");
  await field.fill("");
  await field.pressSequentially("5.6.95");
  await field.blur();
  await expect(field).toHaveValue("05/06/1995");
  await expect(help).toContainText("5 ביוני 1995");
  await expect(help).toContainText("גיל");

  const opener = page.getByRole("button", { name: "בחירת תאריך לידה מלוח" });
  await opener.click();
  const picker = page.getByRole("dialog", { name: "בחירת תאריך לידה" });
  await expect(picker.getByRole("button", { name: "1995", exact: true }).last()).toBeFocused();
  await auditState(page, "/onboarding birth date picker");
  await reflow(page, "/onboarding birth date picker");
  if (info.project.name === "desktop") {
    await page.keyboard.press("ArrowLeft"); await page.keyboard.press("Enter"); // the year before, 1994
    await expect(picker.getByRole("button", { name: "יוני" }).last()).toBeFocused();
    await page.keyboard.press("ArrowLeft"); await page.keyboard.press("Enter"); // July
    await expect(picker.getByRole("group", { name: "יום לידה" })).toBeVisible();
    await picker.getByRole("button", { name: "15 ביולי 1994" }).click();
  } else {
    await picker.getByRole("button", { name: "1994", exact: true }).tap();
    await picker.getByRole("button", { name: "יולי" }).tap();
    await picker.getByRole("button", { name: "15 ביולי 1994" }).tap();
  }
  await expect(picker).toHaveCount(0);
  await expect(field).toHaveValue("15/07/1994");
  await opener.click();
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  await expect(opener).toBeFocused();
  await page.getByRole("button", { name: "שמירת טיוטה" }).click();
  await expect(page.getByText(/הטיוטה נשמרה/)).toBeVisible();
  expect(sql(`select birth_date from onboarding where relationship_id='${relationshipId}'`)).toBe("1994-07-15");
  await page.reload();
  await expect(field).toHaveValue("15/07/1994");
});
