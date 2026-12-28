import {expect,test} from "./test";
import {coachAndTrainee,login,sql} from "./fixtures";

test("photo sets, matched angles and historical selection preserve independent pages and sharing", async({page,context})=>{
  test.setTimeout(180000);
  const {trainee,coach,relationshipId:id}=await coachAndTrainee();
  sql(`insert into private_media(id,relationship_id,owner_id,kind,state,photo_month,photo_angle,uploaded_at,share_with_coach)
    select gen_random_uuid(),'${id}','${trainee.id}','progress_photo','ready',
      date '2024-12-01'-n*interval '1 month',angle,date '2024-12-13'-n*interval '1 month',angle<>'back'
    from generate_series(0,14) n cross join unnest(array['front','side','back']) angle
    where n<>14 or angle='side';
    insert into progress_metrics(relationship_id,measured_on,steps,note,body_fat_percent)
    select '${id}',case when n=61 then date '2023-11-14' else or_private.today()-n end,100+n,'gallery-history-'||n,case when n=61 then 17.5 end from generate_series(1,61) n`);
  await login(page,trainee);
  await page.goto("/app/progress?measures=2");
  const history=page.locator('[aria-labelledby="hist-t"]');
  await expect(history).toContainText("17.5%");
  await expect(history).toContainText("עודכן ב־");
  await history.getByRole("link",{name:/תמונות חודש.*11\.2023.*3\/3/}).click();
  await expect(page.locator("#photos-2023-11")).toContainText("סט מלא");
  await expect(page).toHaveURL(/#photos-2023-11$/);
  await page.goto("/app/progress?part=photos");
  const gallery=page.locator("#gallery");
  const sets=gallery.locator('section[aria-label^="סט חודשי"]');
  const nav=gallery.getByRole("navigation",{name:"חודשי צילום"});
  await expect(page.locator(".slot")).toHaveCount(3);
  await expect(sets).toHaveCount(12);
  await expect(sets.first()).toContainText("סט מלא (3/3 זוויות)");
  await nav.getByText("הבא").click();
  await expect(sets).toHaveCount(3);
  await expect(sets.last()).toContainText("סט חלקי (1/3) · חסר: חזית, גב");
  await gallery.getByLabel("חודש נוסף להשוואה").fill("2024-12");
  await gallery.getByRole("button",{name:"עדכון השוואה"}).click();
  await expect(sets).toHaveCount(4);
  await expect(gallery.locator("#cmp-a")).toHaveValue("2023-12-01");
  await expect(gallery.locator("#cmp-b")).toHaveValue("2024-12-01");
  await gallery.locator("#cmp-a").selectOption("2023-10-01");
  for(const [angle,count] of [["חזית",1],["פרופיל",0],["גב",1]] as const) {
    await gallery.locator(".choice",{hasText:angle}).click();
    await expect(gallery.getByText(`חסרה תמונת ${angle} לחודש זה`)).toHaveCount(count);
  }
  await sets.last().getByRole("button",{name:/צפייה/}).click();
  await sets.last().getByRole("button",{name:/מחיקה: /}).click();
  await sets.last().getByRole("button",{name:"להשאיר"}).click();
  await expect(sets).toHaveCount(4);
  await sets.last().getByRole("button",{name:/מחיקה: /}).click();
  await sets.last().getByRole("button",{name:"כן, למחוק"}).click();
  await expect(sets).toHaveCount(3);
  expect(sql(`select count(*) from private_media where relationship_id='${id}' and state='deletion_pending'
    and not share_with_coach and photo_month='2023-10-01' and photo_angle='side'`)).toBe("1");
  await context.clearCookies();
  await login(page,coach);
  await page.goto("/coach/clients/"+id+"?tab=tracking&measures=4");
  const coachHistory=page.locator('[aria-labelledby="mt-t"]');
  await expect(coachHistory).toContainText("17.5%");
  await coachHistory.getByRole("link",{name:/תמונות חודש.*11\.2023.*2\/3/}).click();
  await expect(page.locator("#photos-2023-11")).toContainText("סט חלקי (2/3)");
  await page.goto("/coach/clients/"+id+"?tab=tracking&checks=2&measures=2&videos=1");
  await expect(sets.first()).toContainText("סט חלקי (2/3) · חסר: גב");
  await expect(gallery.getByRole("button",{name:/מחיקה: /})).toHaveCount(0);
  await gallery.getByLabel("חודש נוסף להשוואה").fill("2023-11");
  await gallery.getByRole("button",{name:"עדכון השוואה"}).click();
  await expect(gallery.locator("#cmp-b")).toHaveValue("2023-11-01");
  const params=new URL(page.url()).searchParams;
  expect(Object.fromEntries(params)).toMatchObject({tab:"tracking",checks:"2",measures:"2",videos:"1"});
  await nav.getByText("הבא").click();
  await expect(sets).toHaveCount(2);
  await expect(gallery.locator("#cmp-b")).toHaveValue("2023-11-01");
});
