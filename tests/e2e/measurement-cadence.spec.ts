import {test,expect} from "./test";
import {reflow} from "../accessibility/check";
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
  const kind=(tab:typeof page,name:string)=>tab.locator("#measuring").getByRole("group",{name});
  for(const tab of [page,stale]) {
    await tab.goto(profile);
    await expect(kind(tab,"שקילה").getByRole("radio",{name:/כמו לכולם \(פעם בשבוע\)/})).toBeChecked();
  }
  await kind(page,"היקפים").getByRole("radio", { name: "פעם בשבועיים", exact: true }).click();
  await expect(page.locator(".undo-bar")).toContainText("נשמר");
  await kind(stale,"שקילה").getByRole("radio", { name: "פעם בחודש", exact: true }).click();
  await expect(stale.locator("#measuring").getByRole("alert")).toContainText("הנתונים השתנו בינתיים");
  await expect(kind(stale,"שקילה").getByRole("radio",{name:/כמו לכולם/})).toBeChecked();
  await stale.close();
  // Any number of days, weeks or months. What cannot be accepted leads back to its field.
  await kind(page,"תמונות התקדמות").getByRole("radio", { name: "אחר", exact: true }).click();
  const every=page.getByLabel("תמונות התקדמות: כל כמה");
  await page.getByLabel("תמונות התקדמות: יחידה").selectOption("month");
  await every.fill("13");
  await page.locator("#measuring").getByRole("button",{name:"שמירה"}).click();
  await expect(every).toBeFocused();
  await expect(page.locator("[data-gap-note]")).toHaveAttribute("data-gap-note","מספר בין 1 ל־12");
  await every.fill("2");
  await page.locator("#measuring").getByRole("button",{name:"שמירה"}).click();
  await expect(page.locator("#measuring")).toContainText("תמונות פעם בחודשיים");
  await kind(page,"שקילה").getByRole("radio", { name: "פעם בחודש", exact: true }).click();
  await expect(page.locator("#measuring")).toContainText("משקל פעם בחודש");
  await page.locator(".undo-bar").getByRole("button",{name:"ביטול"}).click();
  await expect(kind(page,"שקילה").getByRole("radio",{name:/כמו לכולם/})).toBeChecked();
  await reflow(page,"measurement rhythm");
  await page.reload();
  await expect(kind(page,"היקפים").getByRole("radio",{name:"פעם בשבועיים",exact:true})).toBeChecked();
  expect(sql(`select rhythm from or_private.measurement_rhythm where relationship_id='${id}' order by revision desc limit 1`))
    .toBe('{"photos": {"unit": "month", "every": 2}, "circumferences": {"unit": "week", "every": 2}}');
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
