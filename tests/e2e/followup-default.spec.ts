import {expect,test} from "./test";
import {reflow} from "../accessibility/check";
import {coachAndTrainee,login,sql} from "./fixtures";

test("one follow-up schedule covers every trainee, and a personal one replaces it",async({page})=>{
  test.setTimeout(90000);
  const {coach,relationshipId:id}=await coachAndTrainee();
  sql(`insert into or_private.owner_grants(profile_id) values ('${coach.id}');
    insert into public.memberships(relationship_id,tier,starts_on,ends_on,initial_months)
    values('${id}','basic',current_date-2,current_date+90,3);
    update onboarding set birth_date=(or_private.today()-interval '24 years')::date,age_years=null where relationship_id='${id}'`);
  await login(page,coach);
  await page.goto("/coach/settings/training");
  const panel=page.locator("#followup");
  await expect(panel).toContainText("כבוי");
  await panel.getByLabel("שעה בישראל").fill("09:30");
  await panel.getByRole("button",{name:"שמירת תזמון לכולן"}).click();
  await expect(panel.getByRole("status")).toHaveText("התזמון נשמר.");
  await expect(panel).toContainText("פעיל");
  await expect(panel.getByLabel("שעה בישראל")).toHaveValue("09:30");
  await reflow(page,"follow-up default");
  expect(sql(`select string_agg(tier||':'||cadence||':'||also_monthly||':'||enabled,' ' order by tier) from checkin_schedules where coach_id='${coach.id}'`))
    .toBe("basic:monthly:false:true group:monthly:false:true personal:monthly:false:true premium:weekly:true:true");
  await page.goto("/coach/clients/"+id);
  await expect(page.getByText("גיל 24")).toBeVisible();
  await reflow(page,"trainee card with age");
  await page.goto("/coach/clients/"+id+"?tab=tracking");
  const personal=page.locator("details").filter({hasText:"תזמון שאלוני מעקב"});
  await expect(personal.locator("summary")).toContainText("לפי הקבוע לכולן");
  await personal.locator("summary").click();
  await expect(personal.getByLabel("שעה בישראל")).toHaveValue("09:30");
  await reflow(page,"personal follow-up");
  await personal.getByLabel("שליחת השאלונים").uncheck();
  await personal.getByRole("button",{name:"שמירת תזמון"}).click();
  await expect(personal.locator("summary")).toContainText("כבוי");
});
