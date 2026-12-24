import {test,expect} from "./test";
import {coachAndTrainee,login,sql} from "./fixtures";

test("coach intervals persist independently and trainee entries reschedule notifications",async({page,context})=>{
  test.setTimeout(180000);
  const {coach,trainee,relationshipId:id}=await coachAndTrainee();
  sql(`insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months)
    select '${id}','basic',or_private.today()-20,or_private.today()+70,3
    where not exists(select 1 from memberships where relationship_id='${id}' and status='active');
    insert into progress_metrics(relationship_id,measured_on,weight_kg,circumferences_cm)
    values('${id}',or_private.today()-15,65,'{"waist":72}');`);
  const profile="/coach/clients/"+id+"?tab=tracking";
  await login(page,coach);
  const stale=await context.newPage();
  for(const tab of [page,stale]) {
    await tab.goto(profile);
    await tab.getByText("תדירות מדידות אישית",{exact:true}).click();
    await expect(tab.getByLabel("ימים בין שקילות")).toHaveValue("");
  }
  await page.getByLabel("ימים בין מדידות היקפים").fill("14");
  await page.getByRole("button",{name:"שמירת תדירות מדידות"}).click();
  await expect(page.getByText("תדירות המדידות נשמרה.")).toBeVisible();
  await stale.getByLabel("ימים בין שקילות").fill("4");
  await stale.getByRole("button",{name:"שמירת תדירות מדידות"}).click();
  await expect(stale.getByText(/התדירות השתנתה בינתיים/)).toBeVisible();
  await stale.close();
  await page.reload();
  await page.getByText("תדירות מדידות אישית",{exact:true}).click();
  await expect(page.getByLabel("ימים בין מדידות היקפים")).toHaveValue("14");
  await expect(page.getByLabel("ימים בין שקילות")).toHaveValue("");
  expect(sql(`select count(*) from or_private.measurement_cadence where relationship_id='${id}'
    and revision=1 and circumference_days=14 and weight_days is null and actor='${coach.id}'`)).toBe("1");
  await context.clearCookies();
  await login(page,trainee);
  await page.goto("/app/progress");
  const reminders=page.getByRole("region",{name:"מה למדוד היום"});
  await expect(reminders).toContainText("פעם בשבועיים");
  await expect(reminders).toContainText("הגיע הזמן למדוד היקפים");
  await expect(reminders).toContainText("הגיע הזמן למדוד משקל");
  await page.getByText("מדריך ומעקב לקיחת מדדים ותמונות התקדמות",{exact:true}).click();
  await expect(page.getByText(/זרוע \(אופציונלי/)).toBeVisible();
  // The guide names the interval of the reminders, not the two that the written guide offers.
  await expect(page.getByText(/כל כמה זמן מודדים.*היקפים פעם בשבועיים/)).toBeVisible();
  await expect(page.getByText(/אחת לשבועיים או אחת לחודש/)).toHaveCount(0);
  await page.getByLabel("משקל (ק״ג)",{exact:true}).fill("64.5");
  await page.getByRole("button",{name:"שמירת המדידה"}).click();
  await expect(reminders).toContainText("משקל: הכול מעודכן");
  await reminders.getByRole("link",{name:"מדידת היקפים"}).click();
  await page.getByRole("button",{name:"דילוג"}).click();
  await page.getByLabel("מותן (ס״מ)").fill("71.5");
  await page.getByRole("button",{name:"הבא",exact:true}).click();
  for(let i=0;i<4;i++) await page.getByRole("button",{name:"דילוג"}).click();
  await page.getByRole("button",{name:"שמירת ההיקפים"}).click();
  await expect(reminders).toContainText("היקפים: הכול מעודכן");
  expect(sql(`select string_agg(kind||':'||(due_on-last_on),',' order by kind)
    from or_private.measurement_schedule(now(),'${id}') where last_on=or_private.today()`))
    .toBe("circumferences:14,weight:7");
});
