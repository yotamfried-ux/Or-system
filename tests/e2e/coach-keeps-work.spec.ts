import { test, expect } from "./test";
import { coachAndTrainee, login, sql } from "./fixtures";
import { addExercise, publish, unfold } from "./coach-ui";

test("a program being built survives a refresh and a lost connection, and publishes the exact numbers", async ({ page }) => {
  const { coach } = await coachAndTrainee();
  sql(`insert into public.exercises(id,coach_id,name,category) values(gen_random_uuid(),'${coach.id}','לחיצת חזה סינתטית','חזה')`);
  await login(page, coach);
  await page.goto("/coach/programs/new");
  await page.locator("#pname").fill("תוכנית סינתטית");
  await addExercise(page);
  await page.locator(".pb-ex__h button").click();
  await page.locator(".pb-more > summary").click();
  const rpe = page.getByRole("textbox", { name: /RPE/ }).first();
  await rpe.pressSequentially("8.5");
  await expect(rpe).toHaveValue("8.5");

  // An added workout can be removed, and its letter is free again.
  await page.getByRole("button", { name: "הוספת אימון לתוכנית" }).click();
  await expect(page.getByRole("tab")).toHaveCount(2);
  await unfold(page, "אימון B");
  await page.getByRole("button", { name: "הסרת האימון" }).click();
  await expect(page.getByRole("tab")).toHaveCount(1);

  await page.reload();
  await page.getByRole("button", { name: "המשך מהשינויים האלה" }).click();
  await expect(page.locator("#pname")).toHaveValue("תוכנית סינתטית");
  await expect(page.locator(".pb-ex__line")).toContainText("RPE 8.5");

  await page.context().setOffline(true);
  await publish(page, 1);
  await expect(page.locator("#pb-status").getByRole("alert")).toContainText("מה שהוקלד נשאר כאן");
  await expect(page.locator(".pb-ex__line")).toContainText("RPE 8.5");
  await page.context().setOffline(false);
  await publish(page, 1);
  await expect(page.locator("#pb-status").getByRole("status")).toContainText("גרסה 1 פורסמה");
  expect(sql(`select v.workouts->0->'groups'->0->'exercises'->0->'sets'->0->>'rpe' from program_versions v join programs p on p.id=v.program_id where p.coach_id='${coach.id}'`)).toBe("8.5");

  // What was published is no longer offered as unfinished work.
  await page.goto("/coach/programs/new");
  await expect(page.locator("#pname")).toHaveValue("");
  await expect(page.getByRole("button", { name: "המשך מהשינויים האלה" })).toHaveCount(0);
});

test("publishing with an archived exercise names it", async ({ page }) => {
  const { coach } = await coachAndTrainee();
  sql(`insert into public.exercises(id,coach_id,name,category) values(gen_random_uuid(),'${coach.id}','סקוואט סינתטי','רגליים')`);
  await login(page, coach);
  await page.goto("/coach/programs/new");
  await page.locator("#pname").fill("עם תרגיל בארכיון");
  await addExercise(page);
  sql(`update public.exercises set archived_at=now() where coach_id='${coach.id}'`);
  await publish(page, 1);
  await expect(page.locator("#pb-status").getByRole("alert")).toContainText("סקוואט סינתטי");
});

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
