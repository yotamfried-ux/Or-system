import {randomUUID} from "node:crypto";
import {expect,test} from "./test";
import {reflow} from "../accessibility/check";
import {coachAndTrainee,login,rpc,sql} from "./fixtures";

// Notices that mix text with a name, a date, a price or a link, in states the page tour does not reach.
test("health and questionnaire notices stay whole sentences",async({page,browser,baseURL},info)=>{
  test.setTimeout(150000);
  const {coach,trainee,relationshipId:id}=await coachAndTrainee();
  sql(`insert into public.memberships(relationship_id,tier,starts_on,ends_on,initial_months)
    values('${id}','basic',or_private.today()-2,or_private.today()+90,3)`);
  const check=randomUUID(),schedule=randomUUID();
  sql(`insert into checkin_schedules(id,coach_id,relationship_id,cadence,anchor_date,local_time,timezone)
    values('${schedule}','${coach.id}','${id}','monthly',or_private.today()-31,'09:00','Asia/Jerusalem');
    insert into checkins(id,relationship_id,schedule_id,scheduled_at,scheduled_date,timezone,period_start,status,submitted_at)
    values('${check}','${id}','${schedule}',now(),or_private.today(),'Asia/Jerusalem',or_private.today()-30,'submitted',now())`);
  await login(page,trainee);
  await page.goto("/app/checkin/"+check);
  await expect(page.locator(".banner")).toContainText("השאלון נשלח");
  await reflow(page,"questionnaire sent");
  // Signed before the form said that Or reads it: closed to her until the trainee shares it.
  sql(`set session_replication_role=replica; update health_declarations set clearance_required=true where relationship_id='${id}'`);
  await page.goto("/app");
  // The client's document asks for a certificate after a "yes".
  await expect(page.locator("main")).toContainText("לצרף אישור רפואי");
  const other=await (await browser.newContext({...info.project.use,baseURL})).newPage();
  try {
    await login(other,coach);
    await other.goto("/coach/clients/"+id+"?tab=membership");
    await expect(other.locator("#health")).toContainText("התשובות סגורות");
    await expect(other.locator("#health")).not.toContainText("סומנה");
    await page.goto("/app/account");
    await reflow(page,"declaration not shared");
    await page.getByRole("button",{name:"שיתוף ההצהרה עם אור"}).click();
    await expect(page.locator("#health")).toContainText("אור רואה את התשובות והפירוט");
    await other.reload();
    await expect(other.locator("#health")).toContainText("סומנה תשובה ״כן״");
    await reflow(other,"declaration read by the coach");
  } finally { await other.context().close(); }
  sql(`set session_replication_role=replica; update health_declarations set expires_on=or_private.today() where relationship_id='${id}'`);
  await page.goto("/app");
  await page.waitForURL("**/onboarding");
  await expect(page.getByRole("heading",{name:"נשאר רק לחתום"})).toBeVisible();
  await reflow(page,"declaration expired");
});

test("the membership confirmation stays a whole sentence",async({page})=>{
  test.setTimeout(150000);
  const {coach,relationshipId}=await coachAndTrainee();
  sql(`insert into or_private.owner_grants(profile_id) values ('${coach.id}')`);
  const plan=randomUUID(),version=randomUUID();
  await rpc(coach.client,"create_plan_v1",{p_plan_id:plan,p_code:"plan-"+plan.slice(0,8),p_tier:"basic",p_title:"ONLINE BASIC"});
  const saved=await rpc<{revision:number}>(coach.client,"save_plan_draft_v1",{p_plan_id:plan,p_version_id:version,p_expected_revision:null,p_draft:{
    price_minor:25000,currency:"ILS",contract_months:3,renewal:"none",freeze_allowed:true,effective_from:sql("select or_private.today()")
  }});
  await rpc(coach.client,"publish_plan_version_v1",{p_version_id:version,p_expected_revision:saved.revision,p_reason:"נתוני בדיקה בלבד"});
  await login(page,coach);
  await page.goto(`/coach/clients/${relationshipId}?tab=membership`);
  await page.getByRole("button",{name:"פתיחת מסגרת"}).click();
  await expect(page.locator(".banner").filter({hasText:"לאשר פתיחת"})).toBeVisible();
  await reflow(page,"membership confirmation");
});
