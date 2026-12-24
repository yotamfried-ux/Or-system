import sharp from "sharp";
import {auditState,reflow} from "../accessibility/check";
import {expect,test} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {coachAndTrainee,login,sql} from "../e2e/fixtures";

function notice(point:"onboarding"|"health"|"chat") {
  const id=randomUUID();
  sql(`insert into public.content_versions(id,kind,tier,version,content,approved_at)
    select '${id}','collection_notice','${point}',coalesce(max(version),0)+1,
    '{"text":"נוסח בדיקה ${id.slice(0,8)}","controller":"בדיקה","purpose":"בדיקה"}',now()
    from public.content_versions where kind='collection_notice' and tier='${point}'`);
  return id;
}

test("a trainee resumes a partial draft, acknowledges current notices, and the coach reads a declaration with a yes answer",async({page,browser,baseURL},info)=>{
  test.setTimeout(180000);
  expect(process.env.ISOLATED_NOTICE_TEST).toBe("1");
  expect(process.env.GCS_MEDICAL_BUCKET).toBe("synthetic-medical");
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  const {coach,trainee,relationshipId:rel}=await coachAndTrainee({onboarded:false});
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
  await expect(page.getByText("אור רואה את התשובות, את הפירוט ואת האישור הרפואי")).toBeVisible();
  await sign.click();
  await expect(page.locator("textarea:invalid")).toHaveCount(1);
  await page.locator("textarea:invalid").fill("פירוט סינתטי");
  await sign.click();
  await expect(page.getByText("יש הצהרת בריאות בתוקף")).toBeVisible();
  // The certificate is offered right away, and joining goes on without it.
  await expect(page.getByRole("form",{name:"צירוף אישור רפואי"})).toBeVisible();
  await page.reload();
  await expect(page.locator("#ob-tier")).toHaveValue("basic");
  await page.getByRole("button",{name:"שמירה והמשך"}).click();
  await page.getByRole("button",{name:"המשך לתקנון"}).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button",{name:"קראתי ומאשר/ת את התקנון"}).click();
  await page.getByRole("button",{name:"סיום והתחלה"}).click();
  await page.waitForURL("**/app");
  expect(sql(`select count(*) from health_declarations h join declaration_details d on d.declaration_id=h.id where relationship_id='${rel}' and h.clearance_required and d.details='פירוט סינתטי'`)).toBe("1");
  expect(sql(`select count(*) from medical_clearances where relationship_id='${rel}'`)).toBe("0");
  expect(sql(`select count(*) from consents where relationship_id='${rel}'`)).toBe("1");
  await expect(page.getByText("לצרף אישור רפואי")).toBeVisible();
  await page.goto("/app/account");
  await expect(page.locator("#health")).toContainText("אור רואה את התשובות והפירוט");
  const other=await (await browser.newContext({...info.project.use,baseURL})).newPage();
  try {
    await login(other,coach);
    await other.goto("/coach");
    await expect(other.getByText("סומנה תשובה ״כן״ בהצהרת הבריאות")).toBeVisible();
    await other.getByRole("link",{name:"לצפייה בהצהרה"}).first().click();
    const panel=other.locator("#health");
    await expect(panel).toContainText("סומנה תשובה ״כן״ בלפחות שאלה אחת");
    await expect(panel).toContainText("פירוט סינתטי");
    await expect(panel.locator(".cp-yes")).toHaveCount(1);
    await expect(panel).toContainText("עוד לא צורף אישור רפואי");
    // The certificate: an old date is explained, a real one reaches Or, and a wrong file can be taken out.
    const bytes=await sharp({create:{width:64,height:48,channels:3,background:"#eeeeee"}}).png().toBuffer();
    const form=page.getByRole("form",{name:"צירוף אישור רפואי"});
    await form.getByLabel("תאריך הנפקת האישור").fill("2020-01-01");
    await page.locator("#ce-file").setInputFiles({name:"synthetic.png",mimeType:"image/png",buffer:bytes});
    await auditState(page,"/app/account certificate");
    await reflow(page,"/app/account certificate");
    if(process.env.SHOTS) await page.locator("#health").screenshot({path:process.env.SHOTS+"/trainee-"+info.project.name+".png"});
    await form.getByRole("button",{name:"צירוף האישור"}).click();
    await expect(page.locator("#health").getByRole("alert")).toContainText("3 החודשים האחרונים");
    await form.getByLabel("תאריך הנפקת האישור").fill(new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Jerusalem"}).format(new Date()));
    await page.context().setOffline(true);
    await form.getByRole("button",{name:"צירוף האישור"}).click();
    await expect(page.locator("#health").getByRole("alert")).toContainText("הפרטים נשארו כאן");
    await page.context().setOffline(false);
    await form.getByRole("button",{name:"צירוף האישור"}).click();
    await expect(page.locator("#health").getByRole("status")).toContainText("אור רואה אותו");
    await page.goto("/app");
    await expect(page.getByText("לצרף אישור רפואי")).toHaveCount(0);
    await other.goto("/coach");
    await expect(other.getByText("צורף אישור רפואי")).toBeVisible();
    await other.getByRole("link",{name:"לצפייה באישור"}).click();
    if(process.env.SHOTS) await panel.screenshot({path:process.env.SHOTS+"/coach-"+info.project.name+".png"});
    const link=panel.getByRole("link",{name:"צפייה במסמך"});
    const got=await other.evaluate(async url=>{
      const r=await fetch(url);
      return {status:r.status,cache:r.headers.get("cache-control"),bytes:[...new Uint8Array(await r.arrayBuffer())]};
    },(await link.getAttribute("href"))!);
    expect({status:got.status,cache:got.cache}).toEqual({status:200,cache:"private, no-store"});
    expect(Buffer.compare(Buffer.from(got.bytes),bytes)).toBe(0);
    const [opened]=await Promise.all([other.waitForEvent("popup"),link.click()]);
    await expect(opened.locator("img")).toBeVisible();
    await opened.close();
    await auditState(other,"/coach/clients declaration");
    await reflow(other,"/coach/clients declaration");
  } finally { await other.context().close(); }
  const chat=notice("chat");
  await page.goto("/app/messages");
  await expect(page.locator("#chat-body")).toHaveCount(0);
  await ack.click();
  await expect(page.locator("#chat-body")).toBeVisible();
  expect(acknowledged(chat)).toBe("1");
});
