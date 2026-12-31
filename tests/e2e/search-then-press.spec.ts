import { expect, test } from "./test";
import { coachAndTrainee, login, sql } from "./fixtures";

test("a trainee who is pressed right after typing opens, although the search has not run yet", async ({ page }) => {
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  sql(`update public.profiles set display_name='חיפוש מהיר' where id='${trainee.id}'; update public.onboarding set full_name='חיפוש מהיר' where relationship_id='${relationshipId}'`);
  await login(page, coach);
  await page.goto("/coach/programs");
  // The answer about the trainee takes longer than the pause of the search, as on a phone's connection.
  await page.route(`**/coach/programs/for/${relationshipId}*`, async (r) => { await new Promise((d) => setTimeout(d, 900)); await r.continue(); });
  const field = page.getByRole("searchbox", { name: "חיפוש מתאמנים" }), row = page.locator(`a[href="/coach/programs/for/${relationshipId}"]`);
  await expect(row).toBeVisible();
  // Both in one turn: nobody measures the 250 milliseconds between the two.
  await field.pressSequentially("חי");
  await row.click();
  await expect(page).toHaveURL(new RegExp(`/coach/programs/for/${relationshipId}`));
  // The search itself still works.
  await page.goto("/coach/programs");
  await field.fill("אין כזה שם");
  await expect(page).toHaveURL(/[?&]q=/);
  await expect(row).toHaveCount(0);
});
