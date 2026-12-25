import { test, expect } from "./test";
import { coachAndTrainee, login } from "./fixtures";

test("the follow-up schedule confirms a save, and a wrong address is a missing page", async ({ page }) => {
  const { coach, relationshipId } = await coachAndTrainee();
  await login(page, coach);
  await page.goto(`/coach/clients/${relationshipId}?tab=tracking`);
  const panel = page.locator("#followup");
  await panel.getByRole("radio", { name: "תזמון אישי", exact: true }).click();
  await expect(page.locator(".undo-bar")).toContainText("נשמר");
  for (const path of ["clients", "messages", "programs"]) {
    expect((await page.goto(`/coach/${path}/${"-".repeat(36)}`))!.status()).toBe(404);
  }
});
