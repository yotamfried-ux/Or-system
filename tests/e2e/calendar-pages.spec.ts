import { test, expect } from "@playwright/test";
import { coachAndTrainee, extraRoster, login, rpc, sql, workoutToday } from "./fixtures";

test("calendar pages the schedule and active assignments independently and retains historical names",async({page})=>{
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
  await page.goto("/coach/calendar?w=2026-99-99");
  const options=page.locator("#sc-rel option:not([disabled])");
  const items=page.locator(".cal-item");
  await expect(options).toHaveCount(25);
  await expect(items).toHaveCount(100);
  await expect(items.first()).toContainText("אימון בדיקה A");
  await page.getByRole("navigation",{name:"עמודי אימונים"}).getByText("הבא").click();
  await expect(items).toHaveCount(2);
  await page.getByRole("navigation",{name:"עמודי שיבוץ"}).getByText("הבא").click();
  await expect(options).toHaveCount(5);
  await expect(items).toHaveCount(2);
  await page.locator("#sc-search").fill(chosen.name);
  await page.getByRole("search").getByRole("button").click();
  await expect(options).toHaveCount(2);
  await expect(items).toHaveCount(2);
  const ids=await options.evaluateAll(opts=>opts.map(o=>o.getAttribute("value")));
  expect(new Set(ids).size).toBe(2);
  await page.goto("/coach/calendar?rel="+chosen.rel);
  await expect(page.locator("#sc-rel option:checked")).toContainText(chosen.name);
  await expect(page.locator("#sc-rel")).toHaveValue(ids[0]!);
});
