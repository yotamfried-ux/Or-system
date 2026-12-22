import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { coachAndTrainee, laterTodayIso, login, rpc, sql, TZ, workoutToday } from "./fixtures";

test("previous completed sets stay aligned and quick log respects explicit clear and zero",async ({page})=>{
  const {coach,trainee,relationshipId}=await coachAndTrainee();
  const w=await workoutToday(coach,relationshipId);
  const {id}=await rpc<{id:string}>(trainee.client,"open_workout_v1",{p_calendar_workout_id:w.calendarId});
  const item=sql(`select id from workout_items where session_id='${id}' order by group_order limit 1`);
  let revision=0;
  for(const command of [
    {type:"set",item_id:item,ordinal:1,weight_kg:35.5,reps:9,completed:true},
    {type:"set",item_id:item,ordinal:2,weight_kg:44,reps:12,completed:true},
    {type:"finish",outcome:"partial"},
  ]) {
    await rpc(trainee.client,"sync_workout_v1",{p_session_id:id,p_operation_id:randomUUID(),p_base_revision:revision++,p_command:command});
  }
  const next=randomUUID();
  await rpc(coach.client,"schedule_workout_v1",{p_id:next,p_assignment_id:w.assignmentId,p_workout_key:"A",p_scheduled_at:laterTodayIso(45),p_time_zone:TZ});
  const current=await rpc<{id:string}>(trainee.client,"open_workout_v1",{p_calendar_workout_id:next});
  await login(page,trainee);
  await page.goto("/app/workout/"+next);
  const sets=page.locator(".wk-ex").first().locator(".wk-set");
  await expect(sets.first()).toContainText("35.5 ק״ג · 9 חזרות");
  await expect(sets.nth(1)).toContainText("44 ק״ג · 12 חזרות");
  await expect(sets.first().getByLabel(/חזרות/)).toHaveAttribute("placeholder","9");
  await sets.first().locator(".wk-done").click();
  const weight=sets.nth(1).getByLabel(/משקל/);
  await weight.fill("0");
  await weight.blur();
  await expect(page.getByText("נשמר בשרת")).toBeVisible();
  await page.reload();
  await expect(weight).toHaveValue("0");
  await weight.fill("");
  await weight.blur();
  await expect(page.getByText("נשמר בשרת")).toBeVisible();
  await page.reload();
  await expect(weight).toHaveAttribute("placeholder","—");
  await sets.nth(1).locator(".wk-done").click();
  await expect(page.getByText("נשמר בשרת")).toBeVisible();
  expect(sql(`select string_agg(coalesce(weight_kg::text,'none')||'/'||reps,',' order by ordinal)
    from workout_sets where session_id='${current.id}' and completed`)).toBe("35.5/9,none/12");
  expect(sql(`select string_agg(weight_kg||'/'||reps,',' order by ordinal) from workout_sets where session_id='${id}' and completed`)).toBe("35.5/9,44/12");
});

test("workout chooser reaches the last active bonus and alternative, excludes archived links, and restores original",async ({page})=>{
  const {coach,trainee,relationshipId}=await coachAndTrainee();
  const w=await workoutToday(coach,relationshipId);
  sql(`begin;
    create temp table options as select gen_random_uuid() id,n from generate_series(1,12) n;
    insert into exercises(id,coach_id,name,category,archived_at)
      select id,'${coach.id}','אפשרות '||lpad(n::text,2,'0'),'בדיקה',case when n=12 then now() end from options;
    insert into exercise_alternatives(exercise_id,alternative_id) select '${w.exercises[0]}',id from options;
    insert into trainee_bonuses(relationship_id,exercise_id,prescription)
      select '${relationshipId}',id,'[{"reps":8,"rest_seconds":20}]'::jsonb from options;
    commit;`);
  await login(page,trainee);
  await page.getByRole("button",{name:/התחלת אימון/}).click();
  const first=page.locator(".wk-ex").first();
  await first.getByRole("link",{name:"תרגילי בונוס"}).click();
  await expect(page.locator("#bonus-t")).toBeInViewport();
  await expect(page.getByRole("button",{name:"אפשרות 11"})).toHaveCount(0);
  const bonusNav=page.getByRole("navigation",{name:"בונוסים"});
  await bonusNav.getByRole("button",{name:"הבא"}).click();
  await expect(page.getByRole("button",{name:"אפשרות 11"})).toBeVisible();
  await expect(page.getByRole("button",{name:"אפשרות 12"})).toHaveCount(0);
  await bonusNav.getByRole("button",{name:"הקודם"}).click();
  const dialog=page.getByRole("dialog");
  await first.getByRole("button",{name:"תרגיל חלופי"}).click();
  await dialog.getByRole("button",{name:"הבא"}).click();
  await expect(dialog.getByRole("button",{name:"אפשרות 11"})).toBeVisible();
  await expect(dialog.getByRole("button",{name:"אפשרות 12"})).toHaveCount(0);
  await dialog.getByRole("button",{name:"אפשרות 11"}).click();
  await expect(first.getByRole("heading")).toContainText("אפשרות 11");
  await first.getByRole("button",{name:"תרגיל חלופי"}).click();
  await dialog.getByRole("button",{name:"הבא"}).click();
  await dialog.getByRole("button",{name:"סקוואט בדיקה"}).click();
  await expect(first.getByRole("heading")).toContainText("סקוואט בדיקה");
  await bonusNav.getByRole("button",{name:"הבא"}).click();
  await page.getByRole("button",{name:"אפשרות 11"}).click();
  await expect(page.locator(".wk-ex").nth(2).getByRole("heading")).toContainText("אפשרות 11");
});
