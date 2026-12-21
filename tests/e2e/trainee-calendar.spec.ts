import { test, expect } from "@playwright/test";
import { coachAndTrainee, login, sql, workoutToday } from "./fixtures";

test("trainee calendar reaches tied rows years outside the former five-week window", async ({ page }) => {
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  const { assignmentId } = await workoutToday(coach, relationshipId);
  sql(`insert into calendar_workouts(id, relationship_id, assignment_id, workout_key, scheduled_at, time_zone, state)
       select gen_random_uuid(), '${relationshipId}', '${assignmentId}', 'A',
              now() + d * interval '2 years', 'Asia/Jerusalem', case when d=1 then 'planned' else 'cancelled' end
       from generate_series(1,26) i cross join (values (1),(-1)) dates(d)`);
  await login(page, trainee);
  await page.goto("/app/calendar");
  for (const [name, remaining] of [["בהמשך", 2], ["היסטוריית אימונים", 1]] as const) {
    const section = page.getByRole("region", { name, exact: true });
    const rows = section.getByRole("listitem");
    await expect(rows).toHaveCount(25);
    await section.getByRole("link", { name: "לעמוד הבא" }).click();
    await expect(rows).toHaveCount(remaining);
    await expect(rows.first()).toContainText("אימון בדיקה A");
    if (remaining === 2) {
      await section.getByRole("button", { name: "הזזה או ביטול" }).last().click();
      await expect(page.getByRole("dialog")).toContainText("אימון בדיקה A");
      await page.keyboard.press("Escape");
    }
    await section.getByRole("link", { name: "לעמוד הקודם" }).click();
    await expect(rows).toHaveCount(25);
  }
});
