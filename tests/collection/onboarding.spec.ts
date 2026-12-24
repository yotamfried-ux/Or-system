import {auditState,reflow} from "../accessibility/check";
import {expect,test} from "@playwright/test";
import sharp from "sharp";
import {randomUUID} from "node:crypto";
import {coachAndTrainee,login,onboard,sql} from "../e2e/fixtures";

function notice(point:"onboarding"|"health"|"chat") {
  const id=randomUUID();
  sql(`insert into public.content_versions(id,kind,tier,version,content,approved_at)
    select '${id}','collection_notice','${point}',coalesce(max(version),0)+1,
    '{"text":"נוסח בדיקה ${id.slice(0,8)}","controller":"בדיקה","purpose":"בדיקה"}',now()
    from public.content_versions where kind='collection_notice' and tier='${point}'`);
  return id;
}

test("a trainee resumes a partial draft, acknowledges current notices and sees the unresolved clearance requirement",async({page,baseURL})=>{
  test.setTimeout(180000);
  expect(process.env.ISOLATED_NOTICE_TEST).toBe("1");
  expect(process.env.GCS_MEDICAL_BUCKET).toBe("synthetic-medical");
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  const {trainee,relationshipId:rel}=await coachAndTrainee({onboarded:false});
  const first=notice("onboarding");
  const health=notice("health");
  const acknowledged=(id:string)=>sql(`select count(*) from public.notice_receipts where profile_id='${trainee.id}' and content_version_id='${id}'`);
  await page.goto("/login");
  await page.getByLabel("אימייל").fill(trainee.email);
  await page.getByLabel("סיסמה").fill(trainee.password);
  await page.getByRole("button",{name:"כניסה",exact:true}).click();
  await page.waitForURL(/\/onboarding/);
  const ack=page.getByRole("button",{name:/קראתי את ההודעה/});
  await expect(page.getByText("נוסח בדיקה "+first.slice(0,8))).toBeVisible();
  await expect(page.locator("#ob-city")).toHaveCount(0);
  const current=notice("onboarding");
  await ack.click();
  await expect(page.getByText("נוסח בדיקה "+current.slice(0,8))).toBeVisible();
  expect(acknowledged(first)).toBe("0");
  await ack.click();
  await page.locator("#ob-city").fill("חיפה");
  expect(acknowledged(current)).toBe("1");
  await page.getByRole("button",{name:"שמירת טיוטה"}).click();
  await expect(page.getByText(/הטיוטה נשמרה/)).toBeVisible();
  await page.reload();
  await expect(page.locator("#ob-city")).toHaveValue("חיפה");
  expect(sql(`select completed_at is null from onboarding where relationship_id='${rel}'`)).toBe("t");
  for(const [id,value] of Object.entries({birth_date:"1995-06-15",phone:"0501234567",preferred_address:"בשם"}))
    await page.locator("#ob-"+id).fill(value);
  await page.locator("#ob-tier").selectOption("basic");
  await page.getByRole("button",{name:"שמירה והמשך"}).click();
  await expect(page.getByText("נוסח בדיקה "+health.slice(0,8))).toBeVisible();
  await expect(page.locator("#hf-name")).toHaveCount(0);
  await ack.click();
  await expect(page.locator("#hf-name")).toBeVisible();
  expect(acknowledged(health)).toBe("1");
  const questions=page.locator("fieldset.hf-q");
  for(let i=0;i<await questions.count();i++) await questions.nth(i).getByRole("radio",{name:i?"לא":"כן",exact:true}).check();
  const sign=page.getByRole("button",{name:"חתימה על ההצהרה"});
  await sign.click();
  await expect(page.locator("textarea:invalid")).toHaveCount(1);
  await page.locator("textarea:invalid").fill("פירוט סינתטי");
  await sign.click();
  const warning=page.getByText(/נדרש אישור רפואי בתוקף לפני תחילת/);
  await expect(warning).toBeVisible();
  await page.reload();
  await expect(page.locator("#ob-tier")).toHaveValue("basic");
  await page.getByRole("button",{name:"שמירה והמשך"}).click();
  await expect(warning).toBeVisible();
  await page.getByRole("button",{name:"המשך לתקנון"}).click();
  await expect(warning).toBeVisible();
  await page.getByRole("checkbox").check();
  await page.getByRole("button",{name:"קראתי ומאשר/ת את התקנון"}).click();
  await page.getByRole("button",{name:"סיום והתחלה"}).click();
  await page.waitForURL("**/app");
  expect(sql(`select count(*) from health_declarations h join declaration_details d on d.declaration_id=h.id where relationship_id='${rel}' and h.clearance_required and d.details='פירוט סינתטי'`)).toBe("1");
  expect(sql(`select count(*) from medical_clearances where relationship_id='${rel}'`)).toBe("0");
  expect(sql(`select count(*) from consents where relationship_id='${rel}'`)).toBe("1");
  // Synthetic policy exists only in this dedicated local test database.
  sql(`insert into or_private.medical_policies(version,certificate_max_age_months,renewal_interval_months,declaration_interval_months,basis,approved_at,validity_basis)
    values(99103,3,12,24,'synthetic test only',now(),'renewal') on conflict do nothing`);
  await page.goto("/app");
  await page.getByRole("link",{name:"העלאת האישור"}).click();
  const submit=page.getByRole("button",{name:"שליחת האישור לבדיקה"});
  await expect(submit).toBeVisible();
  const form=page.locator("form").filter({has:submit});
  const today=sql("select or_private.today()");
  await form.locator("[name=issued]").fill(today);
  const bytes=await sharp({create:{width:16,height:16,channels:3,background:"#eeeeee"}}).png().toBuffer();
  await form.locator("[name=file]").setInputFiles({name:"synthetic.png",mimeType:"image/png",buffer:bytes});
  await submit.click();
  await expect(page.getByText("אישור רפואי בבדיקה")).toBeVisible();
  await page.reload();
  await expect(page.getByText("אישור רפואי בבדיקה")).toBeVisible();
  await expect(submit).toHaveCount(0);
  expect(sql(`select count(*) from medical_clearances c join private_media m on c.media_id=m.id where c.relationship_id='${rel}'
    and c.review_state='pending' and c.issued_on='${today}' and m.state='ready' and m.kind='medical_document'
    and not m.share_with_coach and m.bucket_id='or-medical-documents'`)).toBe("1");
  await page.goto("/app");
  await expect(page.getByText(/האישור הרפואי התקבל וממתין לבדיקה/)).toBeVisible();
  await page.getByRole("link",{name:"למצב האישור בחשבון"}).click();
  await expect(page.getByText("אישור רפואי בבדיקה")).toBeVisible();
  const chat=notice("chat");
  await page.goto("/app/messages");
  await expect(page.locator("#chat-body")).toHaveCount(0);
  await ack.click();
  await expect(page.locator("#chat-body")).toBeVisible();
  expect(acknowledged(chat)).toBe("1");
});

test("where the approved policy names the coach, the coach checks the certificate and the trainee is told the result",async({page,browser,baseURL},info)=>{
  test.setTimeout(180000);
  // The accounts join before the notices of the other test exist for them.
  const {coach,trainee,relationshipId:rel}=await coachAndTrainee({onboarded:false});
  for(const point of ["onboarding","health"]) sql(`insert into notice_receipts(profile_id,collection_point,content_version_id)
    select '${trainee.id}','${point}',id from content_versions where kind='collection_notice' and tier='${point}' and approved_at is not null`);
  await onboard(trainee,rel,"basic");
  notice("health");
  sql(`insert into or_private.medical_policies(version,certificate_max_age_months,renewal_interval_months,declaration_interval_months,basis,approved_at,validity_basis,coach_reviews)
    values(99200,3,12,24,'synthetic test only',now(),'renewal',true) on conflict do nothing;
    alter table health_declarations disable trigger user;
    update health_declarations set clearance_required=true,content_version_id=or_private.active_content('health',null) where relationship_id='${rel}';
    alter table health_declarations enable trigger user`);
  const other=await (await browser.newContext({...info.project.use,baseURL})).newPage();
  try {
    await login(page,trainee);
    await login(other,coach);
    await other.goto("/coach/clients/"+rel);
    await expect(other.locator("#certificate")).toHaveCount(0);
    const today=sql("select or_private.today()");
    const bytes=await sharp({create:{width:16,height:16,channels:3,background:"#eeeeee"}}).png().toBuffer();
    async function hand() {
      await page.goto("/app");
      await page.getByRole("link",{name:"העלאת האישור"}).click();
      const ack=page.getByRole("button",{name:/קראתי את ההודעה/});
      await expect(ack.or(page.locator("#cl-issued"))).toBeVisible();
      if(await ack.isVisible()) await ack.click();
      await page.locator("#cl-issued").fill(today);
      await expect(page.getByText("רק אור רואה אותו")).toBeVisible();
      await auditState(page,"/app/account certificate upload");
      await reflow(page,"/app/account certificate upload");
      await page.locator("#cl-file").setInputFiles({name:"synthetic.png",mimeType:"image/png",buffer:bytes});
      await page.getByRole("button",{name:"שליחת האישור לבדיקה"}).click();
      await expect(page.getByText("אישור רפואי בבדיקה")).toBeVisible();
      await other.reload();
    }
    await hand();
    const panel=other.locator("#certificate");
    await expect(panel.getByRole("link",{name:"צפייה באישור"})).toBeVisible();
    await auditState(other,"/coach/clients certificate");
    await reflow(other,"/coach/clients certificate");
    await panel.getByRole("button",{name:"האישור לא מתאים"}).click();
    await expect(panel).toContainText("האישור הוחזר");
    await page.goto("/app/account");
    await expect(page.getByText("האישור הקודם לא התאים")).toBeVisible();
    await hand();
    await panel.getByLabel("בתוקף עד").fill("2020-01-01");
    await panel.getByRole("button",{name:"קבלת האישור"}).click();
    await expect(panel).not.toContainText("האישור התקבל");
    await panel.getByLabel("בתוקף עד").fill(sql("select or_private.today()+30"));
    await panel.getByRole("button",{name:"קבלת האישור"}).click();
    await expect(panel).toContainText("האישור התקבל");
    await page.goto("/app");
    await expect(page.locator(".th-clearance")).toHaveCount(0);
  } finally { await other.context().close(); }
});
