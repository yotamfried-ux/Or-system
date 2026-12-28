import {expect,test} from "./test";
import {coachAndTrainee,login,sql,workoutToday,rpc} from "./fixtures";

test("coach and trainee can reach old measures and reports without losing unread alerts",async({page,context})=>{
  test.setTimeout(180000);
  const {coach,trainee,relationshipId:id}=await coachAndTrainee();
  const {assignmentId}=await workoutToday(coach,id);
  await rpc(coach.client,"end_program_assignment_v1",{p_id:assignmentId});
  sql(`insert into progress_metrics(relationship_id,measured_on,weight_kg,steps,note)
      select '${id}',or_private.today()-n,70+n*0.1,4000+n,'measure-'||n from generate_series(1,62) n;
    insert into pain_reports(relationship_id,operation_id,notes,created_at)
      select '${id}',gen_random_uuid(),'report-'||n,now()-n*interval '1 day' from generate_series(1,26) n;
    insert into notifications(relationship_id,recipient_id,kind,dedupe_key,urgency)
      select '${id}','${coach.id}','pain_reported','pain-report:'||id,'urgent' from pain_reports
      where relationship_id='${id}' and notes='report-26';
    insert into calendar_workouts(id,assignment_id,relationship_id,scheduled_at,time_zone,workout_key,state)
      select gen_random_uuid(),'${assignmentId}','${id}',now()-n*interval '1 day','Asia/Jerusalem','A','cancelled'
      from generate_series(1,20) n;
    insert into calendar_workouts(id,assignment_id,relationship_id,scheduled_at,time_zone,workout_key,state)
      values(gen_random_uuid(),'${assignmentId}','${id}',now()-interval '21 days','Asia/Jerusalem','A','cancelled');`);
  const next=async(label:string)=>page.getByRole("navigation",{name:"עמודי "+label}).getByText("הבא").click();
  await login(page,coach);
  await page.goto("/coach/clients/"+id);
  await expect(page.getByRole("alert",{name:"דיווח כאב פתוח"})).toContainText("report-26");
  await next("דיווחי כאב");
  await expect(page.locator('[aria-labelledby="ph-t"]')).toContainText("report-26");
  await page.goto("/coach/clients/"+id+"?tab=training");
  await next("אימונים קודמים");
  await expect(page.locator('[aria-labelledby="ps-t"]')).toContainText("אימון בדיקה A");
  await page.goto("/coach/clients/"+id+"?tab=tracking");
  await next("מדידות");
  await expect(page.getByText(/measure-21$/)).toBeVisible();
  await context.clearCookies();
  await login(page,trainee);
  await page.goto("/app/progress?part=results");
  const history=page.locator('[aria-labelledby="hist-t"] tbody tr');
  await expect(history).toHaveCount(60);
  await page.getByText("מדידות קודמות",{exact:true}).click();
  await expect(history).toHaveCount(2);
  await expect(history.last()).toContainText("measure-62");
  await page.getByText("מדידות חדשות יותר",{exact:true}).click();
  await expect(history.first()).toContainText("measure-1");
});
