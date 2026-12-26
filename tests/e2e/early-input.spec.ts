import { expect, test } from "@playwright/test";
import { coachAndTrainee, login, slowCode } from "./fixtures";

// Signed-in counterpart of landing-early.spec.ts: a form that keeps its fields in React state.
test("a trainee's measurement sent before the code arrives is saved as typed", async ({ page }) => {
  const { trainee } = await coachAndTrainee();
  await login(page, trainee);
  const arrive = await slowCode(page);
  await page.goto("/app/progress?part=entry", { waitUntil: "commit" });
  await page.fill("#m-weight", "71.5");
  await page.getByText("הוספת צעדים, אחוז שומן או תחושה").click();
  await page.fill("#m-steps", "8123");
  await page.getByRole("button", { name: "שמירת המדידה" }).click();
  arrive();
  await expect(page.getByText("המדידה נשמרה.")).toBeVisible();
  expect(new URL(page.url()).search).toBe("?part=entry");
  await page.goto("/app/progress?part=results");
  await expect(page.locator("main")).toContainText("71.5");
  await expect(page.locator("main")).toContainText(/8,?123/);
});
