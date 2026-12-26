import {readFileSync} from "node:fs";
import {expect,test,type Page} from "./test";
import {coachAndTrainee,login,sql} from "./fixtures";
import {auditState,reflow} from "../accessibility/check";

const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBOgAAAAASUVORK5CYII=","base64");
const picture={name:"front.png",mimeType:"image/png",buffer:png};
const card=(page:Page)=>page.getByRole("region",{name:"מה למדוד היום"});
const membership=(id:string)=>`insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months)
  values('${id}','basic',or_private.today()-90,or_private.today()+70,6);`;
const stored=(id:string)=>JSON.parse(readFileSync(process.env.TEST_STORE+"/"+id,"utf8")) as {contentType:string;body:string};

/** The browser asks Storage directly. Answer from the store that the server's double wrote to. */
async function storage(page:Page) {
  await page.route("https://storage.googleapis.com/**",route=>{
    const object=stored(new URL(route.request().url()).pathname.split("/").at(-1)!);
    return route.fulfill({contentType:object.contentType,body:Buffer.from(object.body,"base64")});
  });
}

test("the card leads through what is due, in one round, and each part has its own address",async({page})=>{
  const {trainee,relationshipId:id}=await coachAndTrainee();
  sql(membership(id));
  await login(page,trainee);
  await page.goto("/app/progress?part=measure");
  await expect(page.getByRole("heading",{level:1})).toContainText("1 מתוך 7");
  await expect(page.locator("#ms-value")).toBeFocused();
  // One field and Enter, and the weight is saved before the next one is asked for.
  await page.keyboard.type("64,5"); await page.keyboard.press("Enter");
  await expect(page.getByRole("heading",{name:"חזה"})).toBeVisible(); await expect(page.locator("#ms-value")).toBeFocused();
  expect(sql(`select weight_kg::float8 from progress_metrics where relationship_id='${id}'`)).toBe("64.5");
  await page.getByRole("link",{name:"להמשיך אחר כך"}).click();
  await expect(card(page)).toContainText("נשארו 6 מידות"); await expect(card(page)).toContainText("מה שכבר נמדד היום נשמר");

  await page.getByRole("link",{name:"מדידות גוף, הכול"}).focus(); await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/part=results/);
  await expect(page.getByText("משקל 64.5 ק״ג")).toBeVisible();
  await page.getByRole("link",{name:"חזרה"}).click(); await expect(page).toHaveURL(/\/app\/progress$/);
  await card(page).getByRole("link",{name:"להמשיך"}).click();
  await expect(page.getByRole("heading",{name:"חזה"})).toBeVisible();
  sql(`update progress_metrics set circumferences_cm='{"chest":90,"waist":71,"abdomen":80,"hips":95,"thigh":56,"arm":27}' where relationship_id='${id}'`);
  await page.goto("/app/progress");
  await expect(card(page)).toContainText("המדידות מעודכנות");
  const photos=page.getByRole("region",{name:"תמונות"});
  await expect(photos).toContainText("הגיע הזמן לתמונות"); await expect(photos).toContainText("חזית, פרופיל וגב");
  await photos.getByRole("link",{name:"הוספה"}).click();
  await expect(page.locator(".slot")).toHaveCount(3);
});

test("step by step: where, last time, fixed side only for arm and thigh",async({page,context})=>{
  const {trainee,relationshipId:id}=await coachAndTrainee();
  sql(membership(id)+`insert into progress_metrics(relationship_id,measured_on,weight_kg) values('${id}',or_private.today(),64);
    insert into progress_metrics(relationship_id,measured_on,circumferences_cm) values('${id}',or_private.today()-31,'{"chest":90.5,"thigh":56}')`);
  await login(page,trainee);
  await page.goto("/app/progress?part=measure&tape=1");
  const value=page.locator("#ms-value"), next=page.getByRole("button",{name:"הבא",exact:true}), skip=page.getByRole("button",{name:"דילוג"}), main=page.locator("main");
  const row=()=>sql(`select circumferences_cm::text from progress_metrics where relationship_id='${id}' and measured_on=or_private.today()`);
  await expect(main).toContainText(/בפעם הקודמת \([\d.]+\): 90.5 ס״מ/);
  await expect(main).toContainText("מסביב לחלק הרחב ביותר של בית החזה");
  await expect(page.getByRole("group",{name:/למדוד תמיד/})).toHaveCount(0);
  await next.click(); await expect(value).toHaveAttribute("aria-invalid","true");
  await value.fill("905"); await next.click();
  await expect(page.getByRole("alertdialog")).toContainText("חזה 905 ס״מ?");
  await page.getByRole("button",{name:"תיקון"}).click();
  await expect(value).toBeFocused();
  await value.fill("90"); await value.press("Enter");
  await expect(page.getByRole("heading",{name:"מותן"})).toBeVisible(); await expect(value).toBeFocused();
  await value.fill("71.5"); await next.click();
  await expect(page.getByRole("heading",{name:"בטן"})).toBeVisible();
  await skip.click(); await skip.click();
  await expect(page.getByRole("heading",{name:"ירך"})).toBeVisible();
  // What was typed is still there after a look at another part.
  await value.fill("55.5"); await page.getByRole("link",{name:"להמשיך אחר כך"}).click();
  await expect(card(page)).toContainText("המספר שהוקלד עוד לא נשמר"); await card(page).getByRole("link",{name:"להמשיך"}).click();
  await expect(page.getByRole("heading",{name:"ירך"})).toBeVisible(); await expect(value).toHaveValue("55.5");
  await next.click();
  await expect(page.getByRole("radio",{name:"ימין"})).toBeFocused();
  await page.locator(".choice",{hasText:"ימין"}).click();
  await expect(page.getByRole("heading",{name:"ירך ימין"})).toBeVisible();
  await page.getByRole("button",{name:"שינוי צד"}).click(); await page.locator(".choice",{hasText:"שמאל"}).click();
  await expect(page.getByRole("heading",{name:"ירך שמאל"})).toBeVisible();
  expect(sql(`select leg||'|'||coalesce(arm,'-') from trainee_preferences where relationship_id='${id}'`)).toBe("left|-");
  await context.setOffline(true);
  await next.click();
  await expect(page.locator(".ms [role=alert]")).toBeVisible(); await expect(value).toHaveValue("55.5"); expect(row()).toBe('{"chest": 90, "waist": 71.5}');
  await context.setOffline(false);
  await page.getByRole("button",{name:"לנסות שוב"}).click();
  await expect(page.getByRole("heading",{name:"זרוע"})).toBeVisible();
  await skip.click();
  await expect(main).toContainText("71.5 ס״מ");
  await page.getByRole("button",{name:"תיקון מותן"}).click(); await value.fill("72"); await page.getByRole("button",{name:"סיום"}).click();
  await expect(page.getByText("המדידה נשמרה")).toBeVisible(); await expect(main).toContainText("72 ס״מ");
  expect(row()).toBe('{"chest": 90, "thigh": 55.5, "waist": 72}');
});

test("an unusual weight is a question, and a saved row is corrected or deleted for the coach too",async({page,context})=>{
  test.setTimeout(150000);
  const {coach,trainee,relationshipId:id}=await coachAndTrainee();
  sql(membership(id)+`insert into progress_metrics(relationship_id,measured_on,weight_kg,note) values('${id}',or_private.today()-7,64.5,'שבוע קודם')`);
  await login(page,trainee);
  await page.goto("/app/progress?part=entry");
  const save=page.getByRole("button",{name:"שמירת המדידה"}), rows=()=>sql(`select string_agg(weight_kg::float8::text,',' order by measured_on) from progress_metrics where relationship_id='${id}'`);
  await page.fill("#m-date","2099-01-01"); await page.fill("#m-weight","64"); await save.click();
  const today=sql("select to_char(or_private.today(),'FMDD.FMMM.YYYY')");
  await expect(page.locator("[data-gap-note]")).toHaveAttribute("data-gap-note",`התאריך צריך להיות עד ${today}`);
  await page.reload();
  await page.fill("#m-weight","635"); await save.click();
  await expect(page.getByRole("alertdialog")).toContainText("משקל 635 ק״ג?");
  await page.getByRole("button",{name:"תיקון"}).click();
  await expect(page.locator("#m-weight")).toBeFocused(); expect(rows()).toBe("64.5");
  // A question, never a block.
  await save.click(); await page.getByRole("button",{name:"כן, לשמור"}).click();
  await expect(page.getByText("המדידה נשמרה.")).toBeVisible(); expect(rows()).toBe("64.5,635");

  await page.getByRole("link",{name:"לתוצאות"}).click();
  const history=page.locator('[aria-labelledby="hist-t"] tbody tr');
  await history.first().getByRole("button",{name:/עריכה: המדידה/}).click();
  const dialog=page.getByRole("dialog");
  await dialog.getByLabel("משקל (ק״ג)").fill("63.5"); await dialog.getByLabel("מותן (ס״מ)").fill("71");
  await context.setOffline(true); await dialog.getByRole("button",{name:"שמירת התיקון"}).click();
  await expect(dialog.getByRole("alert")).toBeVisible(); await expect(dialog.getByLabel("משקל (ק״ג)")).toHaveValue("63.5");
  await context.setOffline(false); await dialog.getByRole("button",{name:"שמירת התיקון"}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".mv-now")).toContainText("משקל 63.5 ק״ג, 1 ק״ג פחות מהמדידה הקודמת");
  await expect(page.getByRole("img",{name:/משקל/})).toBeVisible();
  await page.locator(".choice",{hasText:"מותן"}).click();
  await expect(page.locator(".mv-now")).toContainText("מותן 71 ס״מ");
  // Changed meanwhile in another tab: nothing is overwritten.
  await history.last().getByRole("button",{name:/עריכה: המדידה/}).click();
  sql(`update progress_metrics set steps=5000,updated_at=clock_timestamp() where relationship_id='${id}' and weight_kg=64.5`);
  await dialog.getByLabel("משקל (ק״ג)").fill("60"); await dialog.getByRole("button",{name:"שמירת התיקון"}).click();
  await expect(dialog.getByRole("alert")).toContainText("השתנו בינתיים");
  await dialog.getByRole("button",{name:"ביטול"}).click(); await page.reload();
  await history.last().getByRole("button",{name:/מחיקה: המדידה/}).click();
  await dialog.getByRole("button",{name:"להשאיר"}).click(); await expect(history).toHaveCount(2);
  await history.last().getByRole("button",{name:/מחיקה: המדידה/}).click();
  await dialog.getByRole("button",{name:"מחיקת המדידה"}).click();
  await expect(history).toHaveCount(1); expect(rows()).toBe("63.5");
  await context.clearCookies(); await login(page,coach);
  await page.goto(`/coach/clients/${id}?tab=tracking`);
  await expect(page.locator('[aria-labelledby="mt-t"] tbody tr')).toHaveCount(1);
  await expect(page.locator(".mv-now")).toContainText("משקל 63.5 ק״ג");
  await page.locator(".choice",{hasText:"מותן"}).click();
  await expect(page.locator(".mv-now")).toContainText("מותן 71 ס״מ");
});

test("photo slots: upload, retry, share after the upload, replace and delete with a question",async({page,context})=>{
  test.skip(!process.env.TEST_STORE,"needs the storage double");
  test.setTimeout(150000);
  const {coach,trainee,relationshipId:id}=await coachAndTrainee();
  sql(membership(id));
  await storage(page);
  await login(page,trainee);
  await page.goto("/app/progress?part=photos");
  const slot=page.locator(".slot").first(), file=slot.locator("input[type=file]");
  await expect(slot).toContainText("חסר");
  await page.route("**/api/v1/media",r=>r.abort());
  await file.setInputFiles(picture);
  await expect(slot.getByRole("alert")).toContainText("עדיין כאן");
  await page.unroute("**/api/v1/media");
  await slot.getByRole("button",{name:"ניסיון נוסף"}).click();
  await expect(slot.getByText("נשמר. רק אני רואה את התמונה.")).toBeVisible();
  await expect(slot.locator(".chip")).toHaveText("נשמר");
  const ready=(what="count(*)")=>sql(`select ${what} from private_media where relationship_id='${id}' and state='ready' and photo_angle='front' and photo_month=date_trunc('month',or_private.today())`);
  expect(ready()).toBe("1"); const first=ready("id");
  await slot.getByRole("button",{name:/צפייה/}).click();
  await expect(slot.getByRole("img",{name:/תמונת חזית/})).toBeVisible();
  expect(await slot.locator("img").evaluate((e:HTMLImageElement)=>e.naturalWidth)).toBe(1);
  const share=slot.getByRole("switch");
  await expect(share).toHaveAttribute("aria-checked","false");
  await share.click(); await expect(share).toHaveAttribute("aria-checked","true");
  await expect.poll(()=>ready("share_with_coach")).toBe("t");
  await file.setInputFiles(picture);
  await expect(slot.getByRole("alertdialog")).toContainText("להחליף");
  await slot.getByRole("button",{name:"להשאיר את הקיימת"}).click(); expect(ready("id")).toBe(first);
  await page.locator(".choice",{hasText:"גם אור"}).click();
  await file.setInputFiles(picture); await slot.getByRole("button",{name:"כן, להחליף"}).click();
  await expect(slot.getByText("נשמר. אור רואה את התמונה.")).toBeVisible(); expect(ready("id")).not.toBe(first); expect(ready("share_with_coach")).toBe("t");

  // A photo taken last month goes to last month, and the two are then compared in two presses.
  await page.getByRole("link",{name:"לחודש הקודם"}).click();
  await expect(page).toHaveURL(/month=/);
  await page.locator(".slot").first().locator("input[type=file]").setInputFiles(picture);
  await expect(page.locator(".slot").first().locator(".chip")).toHaveText("נשמר");
  expect(sql(`select count(distinct photo_month) from private_media where relationship_id='${id}' and state='ready'`)).toBe("2");
  await page.goto("/app");
  await page.goto("/app/progress?part=photos");
  await page.getByRole("button",{name:"הצגת שתי התמונות"}).click();
  const pair=page.locator(".cmp img"); await expect(pair).toHaveCount(2);
  const [a,b]=await Promise.all([pair.nth(0).boundingBox(),pair.nth(1).boundingBox()]);
  expect(Math.abs(a!.y-b!.y)).toBeLessThan(2); expect(a!.x).toBeGreaterThan(b!.x+b!.width-1);
  expect(await page.locator("#cmp-a").inputValue()<await page.locator("#cmp-b").inputValue()).toBe(true);

  await slot.getByRole("button",{name:/צפייה/}).click();
  await slot.getByRole("button",{name:/מחיקה: /}).click();
  await expect(slot.getByRole("alertdialog")).toContainText("גם אצל אור"); expect(ready()).toBe("1");
  await slot.getByRole("button",{name:"כן, למחוק"}).click();
  await expect(slot.locator(".chip")).toHaveText("חסר"); expect(ready()).toBe("0");
  await context.clearCookies(); await login(page,coach);
  await page.goto(`/coach/clients/${id}?tab=tracking`);
  await expect(page.locator("#gallery")).toContainText("אין עדיין תמונות");
});

test("HEIC is converted where the browser can open it, and explained where it cannot; size is named",async({page})=>{
  test.skip(!process.env.TEST_STORE,"needs the storage double");
  const {trainee,relationshipId:id}=await coachAndTrainee();
  sql(membership(id)); await login(page,trainee);
  await page.goto("/app/progress?part=photos");
  const slot=page.locator(".slot").first(), input=slot.locator("input[type=file]");
  const heic={name:"IMG_1.HEIC",mimeType:"",buffer:Buffer.from("0000ftypheic000000000000")};
  await input.setInputFiles(heic);
  await expect(slot.getByRole("alert")).toContainText("התאימות הגבוהה ביותר");
  await input.setInputFiles({name:"big.png",mimeType:"image/png",buffer:Buffer.alloc(11*1024*1024)});
  await expect(slot.getByRole("alert")).toContainText("עד 10 מ״ב");
  await input.setInputFiles({name:"notes.png",mimeType:"image/png",buffer:Buffer.from("this is not a picture at all")});
  await expect(slot.getByRole("alert")).toContainText("JPEG, PNG או WebP");
  // Safari opens HEIC by itself. Here the decoder is replaced by one that does.
  await page.evaluate(()=>{const c=document.createElement("canvas"); c.width=40; c.height=60; c.getContext("2d")!.fillRect(0,0,40,60);
    window.createImageBitmap=(async()=>Object.assign(c,{close(){}})) as never;});
  await input.setInputFiles(heic);
  await expect(slot.locator(".chip")).toHaveText("נשמר");
  const object=stored(sql(`select id from private_media where relationship_id='${id}' and state='ready'`));
  expect(object.contentType).toBe("image/jpeg");
  expect(Buffer.from(object.body,"base64").subarray(0,3).toString("hex")).toBe("ffd8ff");
});

test("every part is accessible and fits from 320 pixels",async({page})=>{
  test.setTimeout(240000);
  const {trainee,relationshipId:id}=await coachAndTrainee();
  sql(membership(id)+`insert into progress_metrics(relationship_id,measured_on,weight_kg,steps,circumferences_cm,note)
    select '${id}',or_private.today()-7*n,64-n*0.3,7000+n*13,jsonb_build_object('waist',74+n*0.4,'thigh',56),'שבוע '||n from generate_series(0,11) n;
    insert into private_media(id,relationship_id,owner_id,kind,state,photo_month,photo_angle,uploaded_at,share_with_coach)
    select gen_random_uuid(),'${id}','${trainee.id}','progress_photo','ready',date_trunc('month',or_private.today())::date-(n||' month')::interval,a,now(),true
    from generate_series(0,2) n cross join unnest(array['front','side']) a`);
  await login(page,trainee);
  for(const [path,open] of [["",""],["?part=rhythm",""],["?part=strength",""],["?part=entry",""],["?part=measure&tape=1",""],["?part=results",""],["?part=results","עריכת המדידה"],["?part=photos","מחיקת תמונת"]]) {
    await page.goto("/app/progress"+path); await page.waitForLoadState("networkidle");
    if(open==="עריכת המדידה") await page.getByRole("button",{name:/עריכה: המדידה/}).first().click();
    if(open==="מחיקת תמונת") {await page.getByRole("button",{name:/צפייה/}).first().click(); await page.getByRole("button",{name:/מחיקה: /}).click();}
    await auditState(page,"/app/progress"+path+" "+open);
    await reflow(page,"/app/progress"+path+" "+open);
  }
});
