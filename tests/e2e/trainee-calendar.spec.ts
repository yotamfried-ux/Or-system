import { test, expect } from "./test";
import { coachAndTrainee, login, sql, workoutToday } from "./fixtures";

test("trainee calendar reaches tied rows years outside the former five-week window", async ({ page }) => {
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  const { assignmentId } = await workoutToday(coach, relationshipId);
  sql(`insert into calendar_workouts(id, relationship_id, assignment_id, workout_key, scheduled_at, time_zone, state)
       select gen_random_uuid(), '${relationshipId}', '${assignmentId}', 'A',
              now() + d * interval '2 years', 'Asia/Jerusalem', case when d=1 then 'planned' else 'cancelled' end
       from generate_series(1,26) i cross join (values (1),(-1)) dates(d)`);
  await login(page, trainee);
  // The workout of today stands in the week, so each list holds the 26 others.
  for (const [name, path, size, pages] of [["בהמשך", "/app/calendar", 8, 4], ["היסטוריית אימונים", "/app/program?part=history", 25, 2]] as const) {
    await page.goto(path);
    const section = page.getByRole("region", { name, exact: true });
    const rows = section.getByRole("listitem");
    await expect(rows).toHaveCount(size);
    for (let n = 2; n <= pages; n++) {
      await section.getByRole("link", { name: "לעמוד הבא" }).click();
      await expect(section).toContainText("עמוד " + n);
    }
    await expect(rows).toHaveCount(26 - size * (pages - 1));
    await expect(rows.first()).toContainText("אימון בדיקה A");
    if (name === "בהמשך") {
      await section.getByRole("button", { name: "הזזה או ביטול" }).last().click();
      await expect(page.getByRole("dialog")).toContainText("אימון בדיקה A");
      await page.keyboard.press("Escape");
    }
    await section.getByRole("link", { name: "לעמוד הקודם" }).click();
    await expect(rows).toHaveCount(size);
  }
});

test("the coach's scheduling fields never overlap",async({page})=>{
  const {coach,relationshipId}=await coachAndTrainee();
  await workoutToday(coach,relationshipId);
  await login(page,coach);
  await page.goto("/coach/calendar?new=1&rel="+relationshipId);
  await expect(page.locator(".cal-panel .cal-when .field")).toHaveCount(2); // the length is a control of its own, below
  await page.locator(".cal-panel").getByRole("radio",{name:"אחר"}).check();
  for(const width of [900,1024,1280,1400,1440]) {
    await page.setViewportSize({width,height:900});
    const outside=await page.locator(".cal-panel .field").evaluateAll(fields=>fields.filter(f=>{
      const box=f.getBoundingClientRect();
      return [...f.querySelectorAll("input:not([type=radio]),select")].some(i=>{const r=i.getBoundingClientRect();return r.left<box.left-1||r.right>box.right+1;});
    }).length);
    expect(outside,`fields wider than their column at ${width}px`).toBe(0);
  }
});
