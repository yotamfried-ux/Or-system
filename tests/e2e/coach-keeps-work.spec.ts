import { test, expect } from "./test";
import { coachAndTrainee, login } from "./fixtures";

test("the follow-up schedule confirms a save, and a wrong address is a missing page", async ({ page }) => {
  const { coach, relationshipId } = await coachAndTrainee();
  await login(page, coach);
  await page.goto(`/coach/clients/${relationshipId}?tab=tracking`);
  const panel = page.locator("details").filter({ hasText: "תזמון שאלוני מעקב" }).last();
  await panel.locator("summary").click();
  await panel.getByRole("button", { name: "שמירת תזמון" }).click();
  await expect(panel.getByRole("status")).toContainText("התזמון נשמר");
  for (const path of ["clients", "messages", "programs"]) {
    expect((await page.goto(`/coach/${path}/${"-".repeat(36)}`))!.status()).toBe(404);
  }
});
