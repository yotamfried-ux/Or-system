import {expect,test} from "./test";
import {randomUUID} from "node:crypto";
import {coachAndTrainee,login,rpc,sql,workoutToday,TZ} from "./fixtures";
const day=(n:number)=>new Intl.DateTimeFormat("en-CA",{timeZone:TZ}).format(new Date(Date.now()+n*86400000));
const skipTour=(rel:string)=>sql(`insert into trainee_preferences(relationship_id,welcome_seen,tour_seen) values('${rel}',true,true) on conflict(relationship_id) do update set welcome_seen=true,tour_seen=true`);

test("measurement sent without a connection keeps what was typed and says so",async({page,context})=>{
  const {trainee}=await coachAndTrainee(); await login(page,trainee);
  await page.goto("/app/progress?part=entry"); await page.waitForLoadState("networkidle");
  await page.fill("#m-weight","64.4"); await page.getByText("הוספת צעדים, אחוז שומן או תחושה").click(); await page.fill("#m-note","טקסט ארוך שלא רוצים לאבד");
  await context.setOffline(true);
  await page.getByRole("button",{name:"שמירת המדידה"}).click();
  await expect(page.locator("#m-weight")).toHaveValue("64.4");
  await expect(page.locator("main [role=alert]")).toBeVisible();
});

test("check-in sent without a connection keeps the answers",async({page,context})=>{
  const {coach,trainee,relationshipId:rel}=await coachAndTrainee();
  sql(`insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months,status) values('${rel}','basic',or_private.today()-5,or_private.today()+85,3,'active')`);
  await rpc(coach.client,"configure_checkin_v1",{p_relationship_id:rel,p_tier:null,p_cadence:"monthly",p_anchor_date:day(-1),p_local_time:"08:00",p_timezone:TZ,p_enabled:true,p_overdue_after_hours:48});
  sql(`update checkin_schedules set effective_at=now()-interval '8 days' where relationship_id='${rel}'; select or_private.run_engagement_jobs(now())`);
  const id=sql(`select id from checkins where relationship_id='${rel}' limit 1`);
  await login(page,trainee); await page.goto("/app/checkin/"+id); await page.waitForLoadState("networkidle");
  await page.fill("#ck-w","61.5");
  for(const g of await page.getByRole("radiogroup").all()) await g.getByRole("radio",{name:"3",exact:true}).check();
  await page.fill("#ck-wk","הגעתי לאימונים"); await page.fill("#ck-ch","שינה");
  await context.setOffline(true);
  await page.getByRole("button",{name:"שליחת השאלון"}).click();
  await expect(page.locator("#ck-wk")).toHaveValue("הגעתי לאימונים");
});

test("pain report without a connection can be sent again, and a second report is possible",async({page,context})=>{
  const {coach,trainee,relationshipId:rel}=await coachAndTrainee(); const w=await workoutToday(coach,rel);
  await rpc(trainee.client,"open_workout_v1",{p_calendar_workout_id:w.calendarId});
  await login(page,trainee); await page.goto("/app/workout/"+w.calendarId); await page.waitForLoadState("networkidle");
  await page.getByRole("button",{name:"דיווח על כאב או אי-נוחות"}).click();
  await page.fill("#pain-notes","כאב בכתף");
  await context.setOffline(true);
  await page.getByRole("button",{name:"שליחת הדיווח"}).click();
  await context.setOffline(false);
  await expect(page.getByRole("button",{name:/שליחת הדיווח/}),"can be sent again after the connection returns").toBeEnabled({timeout:5000});
});

test("a second pain report in the same workout",async({page})=>{
  const {coach,trainee,relationshipId:rel}=await coachAndTrainee(); const w=await workoutToday(coach,rel);
  await rpc(trainee.client,"open_workout_v1",{p_calendar_workout_id:w.calendarId});
  await login(page,trainee); await page.goto("/app/workout/"+w.calendarId); await page.waitForLoadState("networkidle");
  const open=page.getByRole("button",{name:"דיווח על כאב או אי-נוחות"});
  await open.click(); await page.fill("#pain-notes","כאב בכתף"); await page.getByRole("button",{name:"שליחת הדיווח"}).click();
  await expect(page.getByText("הדיווח התקבל אצל אור.")).toBeVisible();
  await page.keyboard.press("Escape"); await open.click();
  await expect(page.locator("#pain-notes")).toBeVisible({timeout:4000});
});

test("starting a workout without a connection",async({page,context})=>{
  const {coach,trainee,relationshipId:rel}=await coachAndTrainee(); await workoutToday(coach,rel); skipTour(rel);
  await login(page,trainee); await page.waitForLoadState("networkidle");
  await context.setOffline(true);
  await page.getByRole("button",{name:"התחלת אימון"}).click(); await page.waitForTimeout(2500);
  await expect(page.getByRole("button",{name:"התחלת אימון"})).toBeVisible();
});

test("onboarding details without a connection stay in the form",async({page,context})=>{
  const {trainee}=await coachAndTrainee({onboarded:false});
  await page.goto("/login"); await page.getByLabel("אימייל").fill(trainee.email); await page.getByLabel("סיסמה").fill(trainee.password); await page.getByRole("button",{name:"כניסה"}).click();
  await page.waitForURL("**/onboarding"); await page.waitForLoadState("networkidle");
  await page.fill("#ob-city","חיפה"); await page.fill("#ob-phone","050-1234567");
  await context.setOffline(true);
  await page.getByRole("button",{name:"שמירת טיוטה"}).click(); await page.waitForTimeout(2500);
  await expect(page.locator("#ob-city")).toHaveValue("חיפה");
});

test("privacy request without a connection",async({page,context})=>{
  const {trainee}=await coachAndTrainee(); await login(page,trainee); await page.goto("/app/account/privacy"); await page.waitForLoadState("networkidle");
  await page.fill("#pr-det","פירוט הבקשה שלי");
  await page.getByRole("button",{name:"שליחת בקשה"}).click(); await context.setOffline(true);
  await page.getByRole("button",{name:"אישור ושליחה"}).click(); await page.waitForTimeout(2500);
  await expect(page.locator("#pr-det")).toHaveValue("פירוט הבקשה שלי");
});

test("a wrong value is marked at its own field",async({page})=>{
  const {trainee}=await coachAndTrainee(); await login(page,trainee);
  await page.goto("/app/progress?part=entry"); await page.waitForLoadState("networkidle");
  await page.getByText("הוספת צעדים, אחוז שומן או תחושה").click();
  for(const [field,value] of [["#m-weight","שישים"],["#m-steps","7000.5"],["#m-bodyFat","140"]]) {
    await page.fill(field,value); await page.getByRole("button",{name:"שמירת המדידה"}).click();
    await expect(page.locator(field)).toHaveAttribute("aria-invalid","true");
    await page.fill(field,"");
  }
});

test("a workout from yesterday: one that ran past midnight is offered, one that was missed is named so",async({page})=>{
  const {coach,trainee,relationshipId:rel}=await coachAndTrainee(); skipTour(rel); const w=await workoutToday(coach,rel);
  sql(`set session_replication_role=replica; update calendar_workouts set scheduled_at=now()-interval '26 hours' where id='${w.calendarId}'`);
  await login(page,trainee); await page.goto("/app/program?part=history");
  const history=page.locator("section[aria-labelledby=history]");
  await expect(history).toContainText("לא בוצע"); await expect(history).not.toContainText("מתוכנן");
  await rpc(trainee.client,"open_workout_v1",{p_calendar_workout_id:w.calendarId});
  await page.goto("/app"); await expect(page.getByRole("button",{name:"חזרה לאימון"})).toBeVisible();
});

test("a group session is not offered for moving, and a package that ended is not called unopened",async({page})=>{
  const {coach,trainee,relationshipId:rel}=await coachAndTrainee({tier:"group"}); skipTour(rel); const w=await workoutToday(coach,rel);
  sql(`insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months,status) values('${rel}','group',or_private.today()-5,or_private.today()+85,3,'active')`);
  const g=randomUUID();
  await rpc(coach.client,"create_group_session_v1",{p_id:g,p_label:"קבוצת בדיקה",p_scheduled_at:new Date(Date.now()+3*86400000).toISOString(),p_time_zone:TZ});
  await rpc(coach.client,"enroll_group_session_v1",{p_group_session_id:g,p_assignment_id:w.assignmentId,p_workout_key:"A",p_request_id:randomUUID()});
  await login(page,trainee); await page.goto("/app/program");
  const row=page.getByRole("listitem").filter({hasText:"מפגש קבוצתי"});
  await expect(row).toHaveCount(1); await expect(row.getByRole("button")).toHaveCount(0);
  sql(`set session_replication_role=replica; update coach_trainees set origin='self_registration' where id='${rel}'; update memberships set status='expired',starts_on=or_private.today()-95,ends_on=or_private.today()-5 where relationship_id='${rel}'`);
  await page.goto("/app");
  await expect(page.getByRole("heading",{name:"המסלול שלך הסתיים"})).toBeVisible();
  await expect(page.getByText("השירות עוד לא הופעל")).toHaveCount(0);
});
