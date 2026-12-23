import { expect, test, type Locator } from "@playwright/test";
import { coachAndTrainee, login, rpc, sql, workoutToday } from "./fixtures";

const loaded = (img: Locator) => expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBe(480);

test("the looping demonstration reaches the coach's library and the trainee's workout", async ({ page, browser }) => {
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  const w = await workoutToday(coach, relationshipId);
  sql(`update exercises set name_en='Goblet Squat',instructions='יורדים בשליטה ודוחפים את הרצפה.' where id='${w.exercises[0]}'`);

  await rpc(trainee.client, "open_workout_v1", { p_calendar_workout_id: w.calendarId });

  await login(page, coach);
  await page.goto("/coach/programs/exercises?q=Goblet");
  await page.getByText("Goblet Squat").click();
  const shown = page.getByRole("img", { name: /^הדגמה של / });
  await expect(shown).toBeVisible();
  await loaded(shown);
  expect(await shown.evaluate((el: HTMLImageElement) => el.currentSrc)).toContain("/exercises/goblet-squat.gif");
  await page.screenshot({ path: test.info().outputPath("coach.png"), fullPage: true });

  const context = await browser.newContext({ ...test.info().project.use, reducedMotion: "reduce" });
  const calm = await context.newPage();
  try {
    await login(calm, trainee);
    await calm.goto("/app/workout/" + w.calendarId);
    const card = calm.locator(".wk-ex").filter({ hasText: "Goblet Squat" }).first();
    const thumb = card.locator("summary img");
    await thumb.scrollIntoViewIfNeeded();
    await loaded(thumb);
    await calm.screenshot({ path: test.info().outputPath("workout.png") });
    await card.getByText("ביצוע ודגשים").click();
    const large = card.getByRole("img", { name: /^הדגמה של / });
    await expect(large).toBeVisible();
    await loaded(large);
    // Reduced motion gets the still picture, and the card never scrolls sideways.
    expect(await large.evaluate((el: HTMLImageElement) => el.currentSrc)).toContain("/exercises/goblet-squat.png");
    expect(await calm.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await calm.screenshot({ path: test.info().outputPath("workout-open.png") });

    sql(`insert into exercise_videos(id,exercise_id,url,origin,reviewed_by,reviewed_at)
      values(gen_random_uuid(),'${w.exercises[0]}','https://demo.example.test/own','coach','${coach.id}',now())`);
    await calm.reload();
    await expect(card.getByRole("link", { name: "סרטון הדגמה" })).toHaveAttribute("href", "https://demo.example.test/own");
    await expect(card.locator(".ex-demo")).toHaveCount(0);
  } finally { await context.close(); }
});
