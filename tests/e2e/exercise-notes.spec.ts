import { expect, test } from "./test";
import { auditState, reflow } from "../accessibility/check";
import { coachAndTrainee, login, sql, workoutToday } from "./fixtures";

test("a note about an exercise reaches the coach, who answers with the note attached", async ({ page, browser }) => {
  test.setTimeout(180000);
  const { coach, trainee, relationshipId: id } = await coachAndTrainee();
  const work = await workoutToday(coach, id);
  await login(page, trainee);
  await page.goto("/app/workout/" + work.calendarId);
  await page.getByRole("button", { name: "התחלת אימון" }).click();
  const card = page.locator(".wk-ex").first();
  await card.getByRole("button", { name: /הערה לאור/ }).click();
  const field = card.getByLabel(/הערה לאור על התרגיל/);
  await expect(field).toBeFocused();
  await field.fill("הסט האחרון היה כבד מדי");
  await auditState(page, "writing a note about an exercise"); await reflow(page, "writing a note about an exercise");

  // Without a connection the words stay. After a lost answer the second press does not send twice.
  await page.context().setOffline(true);
  await card.getByRole("button", { name: "שליחת ההערה" }).click();
  await expect(card.getByRole("alert")).toContainText("ההערה נשארה כאן");
  await page.context().setOffline(false);
  await expect(field).toHaveValue("הסט האחרון היה כבד מדי");
  await page.route("**/app/workout/**", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fetch(); await route.abort(); await page.unroute("**/app/workout/**");
  });
  await card.getByRole("button", { name: "שליחת ההערה" }).click();
  await expect(card.getByRole("alert")).toBeVisible();
  await card.getByRole("button", { name: "שליחת ההערה" }).click();
  const sent = card.getByRole("list", { name: "הערות שנשלחו לאור" });
  await expect(sent.getByRole("listitem")).toHaveText(/הסט האחרון היה כבד מדי.*נשלח לאור/);
  await expect(field).toHaveCount(0);
  expect(sql(`select count(*) from exercise_notes where relationship_id='${id}'`)).toBe("1");
  await page.reload();
  await expect(sent.getByRole("listitem")).toHaveCount(1);
  await auditState(page, "a note that was sent");

  const ctx = await browser.newContext({ ...test.info().project.use });
  const hers = await ctx.newPage();
  await login(hers, coach);
  await hers.goto("/coach?show=care");
  const row = hers.locator("li", { hasText: "הסט האחרון היה כבד מדי" });
  await expect(row).toContainText("הערה על סקוואט בדיקה");
  await reflow(hers, "a note that waits for an answer");
  // The same note is in the workout and in the progress, each with an answer of its own.
  await hers.goto(`/coach/clients/${id}?tab=training&workout=${work.calendarId}`);
  await expect(hers.locator(".wr-said")).toContainText("הסט האחרון היה כבד מדי");
  await auditState(hers, "a note in the workout");
  await hers.goto(`/coach/clients/${id}?tab=tracking`);
  await hers.getByRole("link", { name: /תשובה להערה על סקוואט בדיקה/ }).click();
  await expect(hers.getByRole("list", { name: "מצורף להודעה" })).toContainText("הסט האחרון היה כבד מדי");
  await expect(hers.locator("#chat-body")).toBeFocused();
  await auditState(hers, "an answer with a note"); await reflow(hers, "an answer with a note");
  await hers.locator("#chat-body").fill("בפעם הבאה נרד 2 קילו");
  await hers.getByRole("button", { name: "שליחה" }).click();
  await expect(hers.locator(".chat__msg.is-mine")).toContainText("הסט האחרון היה כבד מדי");
  await expect(hers).toHaveURL(new RegExp(`/coach/messages/${id}$`));
  await expect(hers.getByRole("list", { name: "מצורף להודעה" })).toHaveCount(0);
  await hers.goto("/coach?show=care");
  await expect(row).toHaveCount(0);
  // An address may also attach a workout, and an unknown target attaches nothing.
  await hers.goto(`/coach/messages/${id}?workout=${work.calendarId}`);
  await expect(hers.getByRole("list", { name: "מצורף להודעה" })).toContainText("אימון בדיקה A");
  await hers.goto(`/coach/messages/${id}?note=${id}`);
  await expect(hers.locator("#chat-body")).toBeVisible();
  await expect(hers.getByRole("list", { name: "מצורף להודעה" })).toHaveCount(0);
  await ctx.close();

  await page.goto("/app/messages");
  await expect(page.locator(".chat__msg")).toContainText(/הערה על התרגיל סקוואט בדיקה.*הסט האחרון היה כבד מדי/);
  await auditState(page, "an answer about a note");
});
