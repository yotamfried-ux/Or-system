import { test, expect } from "./test";
import { coachAndTrainee, extraRoster, login, rpc, sql, workoutToday } from "./fixtures";

test("a crowded day opens whole, and every trainee can be found by name",async({page})=>{
  const {coach,relationshipId}=await coachAndTrainee();
  const {programId,assignmentId}=await workoutToday(coach,relationshipId);
  await rpc(coach.client,"end_program_assignment_v1",{p_id:assignmentId});
  const people=extraRoster(coach,29);
  const chosen=people[28];
  sql(`insert into program_assignments(id,relationship_id,program_id,program_version)
    select gen_random_uuid(),id,'${programId}',1 from coach_trainees
    where coach_id='${coach.id}' and id<>'${relationshipId}';
    insert into program_assignments(id,relationship_id,program_id,program_version)
    values(gen_random_uuid(),'${chosen.rel}','${programId}',1);
    insert into calendar_workouts(id,assignment_id,relationship_id,scheduled_at,time_zone,workout_key,state)
    select gen_random_uuid(),'${assignmentId}','${relationshipId}',now(),'Asia/Jerusalem','A','cancelled'
    from generate_series(1,101);`);
  await login(page,coach);
  // A date that does not exist opens today.
  await page.goto("/coach/calendar?new=1&view=day&w=2026-99-99");
  const form=page.getByRole("form",{name:"אימון חדש"}),names=form.locator("[name=nw-who]");
  await expect(names).toHaveCount(25);
  await expect(form).toContainText("מוצגות 25 הראשונות");
  await form.getByLabel("חיפוש לפי שם").fill(chosen.name);
  await expect(names).toHaveCount(1);
  await names.click();
  await expect(form.getByLabel("תוכנית").locator("option")).toHaveCount(2);
  await page.keyboard.press("Escape");
  // The program of these has ended, and they still carry its name.
  await page.locator(".cal-filter button").click();
  await page.getByLabel("להציג גם אימונים שבוטלו").check();
  await page.keyboard.press("Escape");
  await page.getByRole("group",{name:"איזה יומן"}).getByRole("button",{name:"אונליין"}).click();
  const items=page.locator("[data-entry].is-cancelled"); // with the one that ended together with the program
  await expect(items).toHaveCount(102);
  await expect(items.first()).toContainText("בוטל");
  await page.goto("/coach/calendar?rel="+chosen.rel);
  await expect(form.locator(".cal-who")).toContainText(chosen.name);
});
