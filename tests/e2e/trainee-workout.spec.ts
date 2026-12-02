import { expect, test } from "@playwright/test";
import { coachAndTrainee, login, sql, workoutToday } from "./fixtures";

// U01, U05, U06-adjacent, R14–R16, N05: start, log sets through the queue, finish; assert authoritative DB state.
test("trainee starts a workout, marks sets and finishes partially; DB agrees after reload", async ({ page }) => {
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  const w = await workoutToday(coach, relationshipId);
  await login(page, trainee);
  await expect(page.getByRole("heading", { name: "אימון בדיקה A" })).toBeVisible();
  // viewing the home page must not open a session
  expect(sql(`select count(*) from workout_sessions where calendar_workout_id='${w.calendarId}'`)).toBe("0");
  await page.getByRole("button", { name: /התחלת אימון/ }).click();
  await page.waitForURL(`**/app/workout/${w.calendarId}`);
  await expect(page.getByRole("heading", { name: "סקוואט בדיקה" })).toBeVisible();

  await page.getByLabel("משקל בקילוגרם, סט 1").first().fill("42.5");
  await page.getByLabel("משקל בקילוגרם, סט 1").first().blur();
  await page.getByRole("button", { name: /בוצע\?.*סט 1/ }).first().click();
  await expect(page.getByRole("status").filter({ hasText: "נשמר בשרת" }).first()).toBeVisible();
  await expect.poll(() => sql(`select ws.weight_kg::text||'|'||ws.completed from workout_sets ws join workout_sessions s on s.id=ws.session_id join workout_items i on i.session_id=s.id and i.id=ws.item_id where s.calendar_workout_id='${w.calendarId}' and i.display_name='סקוואט בדיקה' and ws.ordinal=1`)).toBe("42.5|true");

  await page.reload();
  await expect(page.getByLabel("משקל בקילוגרם, סט 1").first()).toHaveValue("42.5");
  await expect(page.getByRole("button", { name: /בוצע.*סט 1/ }).first()).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "סיום אימון" }).click();
  await expect(page.getByRole("dialog")).toContainText("סומנו 1 מתוך 4");
  await page.getByRole("button", { name: "סיום חלקי ושמירה" }).click();
  await expect(page.getByRole("status").filter({ hasText: "האימון נשמר כחלקי" })).toBeVisible();
  await expect.poll(() => sql(`select state from workout_sessions where calendar_workout_id='${w.calendarId}'`)).toBe("partial");
  expect(sql(`select state from calendar_workouts where id='${w.calendarId}'`)).toBe("partial");
});

test("offline: a set is saved on the device and synced exactly once after reconnect (U22)", async ({ page, context }) => {
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  const w = await workoutToday(coach, relationshipId);
  await login(page, trainee);
  await page.getByRole("button", { name: /התחלת אימון/ }).click();
  await page.waitForURL(`**/app/workout/${w.calendarId}`);
  await expect(page.getByRole("heading", { name: "סקוואט בדיקה" })).toBeVisible();
  await context.setOffline(true);
  await page.getByRole("button", { name: /בוצע\?.*סט 2/ }).first().click();
  await expect(page.getByText("אין חיבור. האימון נשמר במכשיר")).toBeVisible();
  expect(sql(`select count(*) from workout_sets ws join workout_sessions s on s.id=ws.session_id where s.calendar_workout_id='${w.calendarId}' and ws.completed`)).toBe("0");
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => sql(`select count(*) from workout_sets ws join workout_sessions s on s.id=ws.session_id where s.calendar_workout_id='${w.calendarId}' and ws.completed`)).toBe("1");
  const rev = sql(`select revision from workout_sessions where calendar_workout_id='${w.calendarId}'`);
  await page.reload();
  await page.waitForTimeout(1500);
  expect(sql(`select revision from workout_sessions where calendar_workout_id='${w.calendarId}'`)).toBe(rev);
});
