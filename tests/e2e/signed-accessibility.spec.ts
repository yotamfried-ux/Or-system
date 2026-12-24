import {test,expect,type Page} from "./test";
import {sections as settingsSections} from "../../src/app/(coach)/coach/settings/sections";
import {coachRoutes,traineeRoutes,onboarding,preview} from "../accessibility/inventory";
import {auditState,reflow} from "../accessibility/check";
import {randomUUID} from "node:crypto";
import {admin,coachAndTrainee,login,rpc,sql,workoutToday} from "./fixtures";


async function audit(page:Page,route:string) {
  const label=route.split("?digest=")[0].replace(/[a-f0-9-]{36}/g,"[id]");
  await test.step(label,async()=>{
    const response=await page.goto(route,{timeout:30000});
    expect.soft(response?.ok(),route).toBe(true);
    expect.soft(new URL(page.url()).pathname,route).toBe(route.split("?")[0]);
    await auditState(page,label);
    if(!route.startsWith(preview)) await expect(page.locator("main .shell__access a")).toHaveAttribute("href","/accessibility");
    if(route.endsWith("?invite=1")) {
      const modal=page.getByRole("dialog");
      await expect(modal).toBeVisible();
      await expect(page.locator("#inv-email")).toBeFocused();
      const stops=await modal.locator("button:enabled:visible, input:enabled:visible, select:enabled:visible, textarea:enabled:visible, a[href]:visible, [tabindex='0']:visible").count();
      expect(stops).toBeGreaterThan(1);
      for(const key of ["Tab","Shift+Tab"]) for(let step=0;step<=stops;step++) {
        await page.keyboard.press(key);
        expect.soft(await modal.evaluate(e=>e.contains(document.activeElement)),key+" stays in the invitation dialog").toBe(true);
      }
    } else {
    await page.keyboard.press("Tab");
    const first=await page.evaluate(()=>document.activeElement?.getAttribute("href"));
    expect.soft(first,route+" keyboard skip").toBe("#main");
    if(first==="#main") {
      await page.keyboard.press("Enter");
      expect.soft(await page.evaluate(()=>document.activeElement?.id),route+" skip destination").toBe("main");
    }
    }
    await reflow(page,label);
    if(route.endsWith("?invite=1")) {
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page.getByRole("button",{name:"הזמנת מתאמנת",exact:true})).toBeFocused();
    }
  },{timeout:60000});
}

for(const role of ["coach","trainee"] as const) test("signed accessibility "+role,async({page})=>{
  test.setTimeout(600000);
  const {coach,trainee,relationshipId:id}=await coachAndTrainee();
  await rpc(admin,"grant_owner_v1",{p_profile_id:coach.id});
  const workout=await workoutToday(coach,id);
  const check=randomUUID(),schedule=randomUUID();
  sql(`insert into checkin_schedules(id,coach_id,relationship_id,cadence,anchor_date,local_time,timezone)
    values('${schedule}','${coach.id}','${id}','monthly',current_date-31,'09:00','Asia/Jerusalem');
    insert into checkins(id,relationship_id,schedule_id,scheduled_at,scheduled_date,timezone,period_start)
    values('${check}','${id}','${schedule}',now(),current_date,'Asia/Jerusalem',current_date-30)`);
  await login(page,role==="coach"?coach:trainee);
  const customer="/coach/clients/"+id;
  const routes=role==="coach"?[
    ...coachRoutes.flatMap(path=>path.endsWith("[section]")?settingsSections.map(x=>path.replace("[section]",x.key)):path.replace("[id]",path.startsWith("/coach/programs/")?workout.programId:id)),
    customer+"?tab=tracking",customer+"?tab=training",customer+"?tab=membership",
    "/coach/programs/new","/coach/clients?invite=1"]:
    traineeRoutes.map(path=>path.replace("[id]",path.startsWith("/app/checkin/")?check:workout.calendarId));
  for(const route of routes) {
    await audit(page,route);
    if(route==="/coach/settings/website") {
      const href=await page.locator('a[href^="'+preview+'?digest="]').getAttribute("href");
      expect(href).toBeTruthy();
      await audit(page,href!);
      await expect(page.locator(".v5-lp")).toHaveCount(1);
      await page.locator("main>div.panel summary").click();
      await auditState(page,"preview text");
      await reflow(page,"preview text");
      await audit(page,preview);
    }
  }
});

test("onboarding initial form and welcome state",async({page})=>{
  const {trainee}=await coachAndTrainee({onboarded:false});
  await page.goto("/login");
  await page.getByLabel("אימייל").fill(trainee.email);
  await page.getByLabel("סיסמה").fill(trainee.password);
  await page.getByRole("button",{name:"כניסה"}).click();
  await page.waitForURL(/\/(onboarding|app)(\/|$)/);
  await audit(page,onboarding);
  await audit(page,onboarding+"?welcome=1");
});
