import {expect,test} from "./test";
import {coachAndTrainee,login,rpc,sql,workoutToday} from "./fixtures";

// The documents are required also from someone who joined before they were published.
test("someone who joined earlier signs both documents before the next workout",async({page})=>{
  const {coach,trainee,relationshipId}=await coachAndTrainee();
  const w=await workoutToday(coach,relationshipId);
  sql(`set session_replication_role=replica; delete from declaration_details where declaration_id in (select id from health_declarations where relationship_id='${relationshipId}');
    delete from health_declarations where relationship_id='${relationshipId}'; delete from consents where relationship_id='${relationshipId}'`);
  await expect(rpc(trainee.client,"open_workout_v1",{p_calendar_workout_id:w.calendarId})).rejects.toThrow("documents_required");

  await login(page,trainee);
  await page.goto("/app");
  await page.waitForURL("**/onboarding");
  await expect(page.getByRole("heading",{name:"נשאר רק לחתום"})).toBeVisible();
  await expect(page.getByRole("button",{name:"חזרה לפרטים"})).toHaveCount(0);
  const today=new Intl.DateTimeFormat("he-IL",{timeZone:"Asia/Jerusalem",day:"numeric",month:"numeric",year:"numeric"}).format(new Date());
  await expect(page.getByText("תאריך חתימה")).toContainText(today);
  for(const no of await page.locator(".hf-q").getByLabel("לא").all()) await no.check();
  await page.getByRole("button",{name:"חתימה על ההצהרה"}).click();
  await expect(page.getByText("יש הצהרת בריאות בתוקף")).toBeVisible();
  await page.getByRole("button",{name:"המשך לתקנון"}).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button",{name:/קראתי ומאשר/}).click();
  await expect(page.getByText("התקנון אושר")).toBeVisible();
  await page.getByRole("button",{name:"סיום והתחלה"}).click();
  await page.waitForURL("**/app");
  await page.getByRole("button",{name:/התחלת אימון/}).click();
  await page.waitForURL(`**/app/workout/${w.calendarId}`);
  expect(sql(`select (signed_at at time zone 'Asia/Jerusalem')::date=or_private.today() and expires_on=(or_private.today()+interval '2 years')::date from health_declarations where relationship_id='${relationshipId}'`)).toBe("t");
});
