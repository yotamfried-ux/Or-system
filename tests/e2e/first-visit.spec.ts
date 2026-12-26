import { test, expect } from "./test";
import { coachAndTrainee, login } from "./fixtures";

const PAGES = ["/app", "/app/progress", "/app/progress?part=rhythm", "/app/progress?part=strength", "/app/progress?part=results", "/app/progress?part=photos", "/app/progress?part=measure", "/app/progress?part=entry", "/app/program", "/app/groups", "/app/messages", "/app/account"];

// A person who has just joined has no membership, program, workout or measurement. Every page still opens.
test("every trainee page opens for a person who has just joined", async ({ page }) => {
  const { trainee } = await coachAndTrainee();
  await login(page, trainee);
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.locator("main h1").first(), path).toBeVisible();
    await expect(page.getByText("לא הצלחנו לטעון את המידע"), path).toHaveCount(0);
  }
});
