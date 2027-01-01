import {type Locator,type Page} from "@playwright/test";
import {expect,test} from "./test";
import {coachAndTrainee,login,sql} from "./fixtures";
import {reflow} from "../accessibility/check";
import { askSend, startFor, unfold } from "./coach-ui";

// One rule on every screen: a press never fails silently. The page goes back to the first missing field with a small note.
const guide=(page:Page)=>page.locator("[data-required-guide]");
async function ledTo(page:Page,field:Locator,text:string|RegExp) {
  await expect(guide(page)).toContainText(text);
  await expect(field).toBeFocused();
  await expect(field).toBeInViewport();
  await expect(page.locator("[data-gap-note]")).toHaveCount(1);
}

// Found by both-sides.spec.ts under load: the press was answered with "first press" the same button that had just been pressed.
test("joining: going on while the signature is still being saved says so, and works once it was saved",async({page})=>{
  const {trainee}=await coachAndTrainee({onboarded:false});
  await login(page,trainee); await page.waitForURL("**/onboarding");
  for(const [k,v] of Object.entries({birth_date:"1995-06-15",phone:"050-0000000",city:"נתניה",preferred_address:"את"})) await page.locator("#ob-"+k).fill(v);
  await page.locator("#ob-tier").selectOption("basic");
  await page.getByRole("button",{name:"שמירה והמשך"}).click();
  const questions=page.locator("fieldset.hf-q"); await expect(questions.first()).toBeVisible();
  for(let i=0;i<await questions.count();i++) await questions.nth(i).getByRole("radio",{name:"לא",exact:true}).check();
  let release=()=>{}; const held=new Promise<void>(r=>{release=r;});
  await page.route("**/onboarding",async route=>{ if(route.request().method()==="POST") await held; await route.continue(); });
  await page.getByRole("button",{name:"חתימה על ההצהרה"}).click();
  const onward=page.getByRole("button",{name:"המשך לתקנון"});
  await onward.click();
  await ledTo(page,onward,"עוד רגע, השמירה עוד לא הסתיימה");
  release();
  await expect(page.getByText("יש הצהרת בריאות בתוקף.")).toBeVisible();
  await expect(page.locator("[data-gap-note]")).toHaveCount(0); await expect(guide(page)).toHaveText("");
  await onward.click();
  await expect(page.locator('input[type="checkbox"][required]')).toBeVisible();
});

test("joining: every missing answer is shown in turn, and the form goes on when all are filled",async({page})=>{
  test.setTimeout(90000);
  const {trainee,relationshipId}=await coachAndTrainee({onboarded:false});
  await login(page,trainee);
  await page.goto("/onboarding");
  const save=page.getByRole("button",{name:"שמירה והמשך"}).first();
  await save.click();
  await ledTo(page,page.locator("#ob-birth_date"),/שדה חובה.*תאריך לידה/);
  await expect(page.locator("#ob-birth_date")).toHaveAttribute("aria-invalid","true");
  await reflow(page,"required fields guide");
  await page.locator("#ob-birth_date").fill("1995-06-15");
  await expect(page.locator("#ob-birth_date")).not.toHaveAttribute("aria-invalid","true");
  await expect(page.locator("[data-gap-note]")).toHaveCount(0);
  await save.click();
  await ledTo(page,page.locator("#ob-phone"),"טלפון");
  for(const [id,value] of Object.entries({phone:"0501234567",city:"חיפה",preferred_address:"את"})) await page.locator("#ob-"+id).fill(value);
  await save.click();
  await ledTo(page,page.locator("#ob-tier"),/מסלול|תוכנית|ליווי/);
  await page.locator("#ob-tier").selectOption("basic");
  await save.click();

  const groups=page.locator("fieldset.hf-q");
  const onward=page.getByRole("button",{name:"המשך לתקנון"});
  await onward.click();
  await ledTo(page,groups.first().getByRole("radio").first(),"צריך לבחור תשובה");
  for(const g of await groups.all()) await g.getByRole("radio",{name:"לא",exact:true}).check();
  await onward.click();
  await ledTo(page,page.getByRole("button",{name:"חתימה על ההצהרה"}).first(),"קודם צריך ללחוץ על");
  expect(sql(`select count(*) from health_declarations where relationship_id='${relationshipId}'`)).toBe("0");
  await page.locator("#ob-health form").getByRole("button",{name:"חתימה על ההצהרה"}).click();
  await expect(page.getByText("יש הצהרת בריאות בתוקף")).toBeVisible();
  await onward.click();
  await page.getByRole("button",{name:"סיום והתחלה"}).click();
  await ledTo(page,page.locator('#ob-terms input[type="checkbox"]'),"צריך לסמן כדי להמשיך");
  expect(sql(`select completed_at is null from onboarding where relationship_id='${relationshipId}'`)).toBe("t");
});

test("joining: an entry that is refused is named at its own field, not in a general message",async({page})=>{
  const {trainee,relationshipId}=await coachAndTrainee({onboarded:false});
  await login(page,trainee);
  await page.goto("/onboarding");
  // The three steps are equal and in one row, whatever their labels.
  const steps=await page.locator(".ob-steps li").evaluateAll(all=>all.map(e=>{const b=e.getBoundingClientRect();return [b.top,b.width,b.height].map(Math.round).join()}));
  expect(steps).toHaveLength(3);
  expect(new Set(steps).size).toBe(1);
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute("content","only light");
  const save=page.getByRole("button",{name:"שמירה והמשך"}).first();
  const child=new Date().getFullYear()-4;
  for(const [id,value] of Object.entries({birth_date:`${child}-01-15`,phone:"12",city:"חיפה",preferred_address:"בשם"})) await page.locator("#ob-"+id).fill(value);
  await page.locator("#ob-tier").selectOption("basic");
  await save.click();
  await ledTo(page,page.locator("#ob-phone"),"מספר הטלפון לא תקין");
  // As a phone's autofill gives it: an invisible direction mark and a typographic dash.
  await page.locator("#ob-phone").fill("\u200e050\u20111234567");
  await save.click();
  await ledTo(page,page.locator("#ob-birth_date"),"מגיל 18");
  await expect(page.locator(".banner--urgent")).toHaveCount(0);
  await page.locator("#ob-birth_date").fill("1995-06-15");
  await expect(page.locator("[data-gap-note]")).toHaveCount(0);
  await save.click();
  await expect(page.locator("fieldset.hf-q").first()).toBeVisible();
  expect(sql(`select phone from onboarding where relationship_id='${relationshipId}'`)).toBe("050-1234567");
});

test("follow-up form, sign-in and the public form lead to what is missing",async({page})=>{
  await page.goto("/login");
  await page.getByRole("button",{name:"כניסה",exact:true}).click();
  await ledTo(page,page.locator("#email"),"אימייל");
  await page.locator("#email").fill("a@example.com");
  await page.getByRole("button",{name:"כניסה",exact:true}).click();
  await ledTo(page,page.locator("#password"),"סיסמה");
  await page.goto("/#contact");
  await page.locator("#lead-name").fill("דנה");
  await page.getByRole("button",{name:"שליחת פנייה"}).click();
  await ledTo(page,page.locator("#lead-contact"),"טלפון");
  await page.locator("#lead-contact").fill("0501234567");
  await expect(page.locator("[data-gap-note]")).toHaveCount(0);
});

test("the coach's screens lead to what is missing, inside dialogs too",async({page})=>{
  test.setTimeout(90000);
  const {coach,relationshipId:id}=await coachAndTrainee();
  sql(`insert into or_private.owner_grants(profile_id) values ('${coach.id}')`);
  await login(page,coach);
  await page.goto("/coach/clients?invite=1");
  const dialog=page.getByRole("dialog");
  await dialog.getByRole("button",{name:"שליחת הזמנה"}).click();
  await ledTo(page,page.locator("#inv-email"),"אימייל");
  await expect(dialog).toBeVisible();
  await page.goto("/coach/programs/for/"+id);
  await page.getByRole("radio",{name:/מהעתקה/}).check();
  await page.getByRole("button",{name:"המשך לתרגילים"}).click();
  await expect(page.locator("[data-gap-note]")).toBeVisible();
  await startFor(page,id,/מתוכנית חדשה/);
  await askSend(page);
  await expect(dialog).toContainText("עוד אין תרגילים"); // nothing to send yet, and the way on is offered
  await dialog.getByRole("button",{name:/^הוספת תרגילים/}).click();
  await dialog.getByRole("button",{name:"בוחרים תרגילים מהרשימה"}).click();
  await ledTo(page,page.locator("#pp-q"),"מסמנים תרגיל");
  await dialog.getByRole("button",{name:"סגירה"}).click();
  await page.goto("/coach/clients/"+id+"?tab=membership");
  const limit=page.getByRole("button",{name:"הגבלת הזמנה"});
  await unfold(page,"הגבלות הזמנה");
  await expect(limit).toBeVisible(); { await limit.click(); await ledTo(page,page.locator("#rst-r"),"סיבת הגבלת הזמנות"); }
});

test("follow-up and measurement rhythm: an empty number or date is shown at its field, and nothing is saved",async({page})=>{
  const {coach}=await coachAndTrainee();
  await login(page,coach);
  await page.goto("/coach/settings/tracking");
  const weight=page.locator("#measuring").getByRole("group",{name:"שקילה"});
  await weight.getByRole("radio",{name:"אחר"}).click();
  const every=page.getByLabel("שקילה: כל כמה");
  await every.fill("");
  await page.locator("#measuring").getByRole("button",{name:"שמירה"}).click();
  await ledTo(page,every,"שדה חובה");
  expect(sql(`select count(*) from or_private.measurement_rhythm where coach_id='${coach.id}'`)).toBe("0");
  await page.getByRole("switch",{name:"לשלוח שאלון קבוע לכולם"}).click();
  await expect(page.locator(".undo-bar")).toContainText("נשמר");
  const date=page.locator("#followup").getByLabel("השאלון הבא"), before=sql(`select max(anchor_date) from checkin_schedules where coach_id='${coach.id}'`);
  await date.fill("");
  await date.blur();
  await ledTo(page,date,"צריך לבחור תאריך");
  expect(sql(`select max(anchor_date) from checkin_schedules where coach_id='${coach.id}'`)).toBe(before);
});

test("the calendar's panel for a new workout leads to what is missing, and stores nothing",async({page})=>{
  const {coach}=await coachAndTrainee();
  await login(page,coach);
  await page.goto("/coach/calendar?view=day");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button",{name:"אימון חדש"}).first().click();
  const panel=page.getByRole("dialog"), book=panel.getByRole("button",{name:"קביעת האימון"});
  await expect(panel.locator("input[name=nw-who]")).not.toHaveCount(0);
  await book.click();
  await expect(guide(page)).toBeVisible();
  await expect(panel.locator("input[name=nw-who]").first()).toBeFocused();
  // A name that nobody has: there is nothing to choose, so the way goes back to the search.
  await panel.getByLabel("חיפוש לפי שם").fill("אין כזאת");
  await expect(panel.getByRole("status")).toContainText("לא נמצאה");
  await book.click();
  await expect(panel.getByLabel("חיפוש לפי שם")).toBeFocused();
  await panel.getByRole("radio",{name:"לקבוצה"}).check();
  await book.click();
  await ledTo(page,panel.getByLabel("שם הקבוצה"),"שם הקבוצה");
  await panel.getByLabel("שם הקבוצה").fill("בוקר");
  await panel.getByLabel("תאריך").fill("");
  await book.click();
  await ledTo(page,panel.getByLabel("תאריך"),"תאריך");
  // Open for sign-up, it needs a number of places.
  await panel.getByLabel("תאריך").fill(sql("select or_private.today()+3"));
  await panel.getByLabel("שעה").selectOption("10:00");
  await panel.getByRole("radio",{name:"פתוחה"}).check();
  await panel.getByLabel("כמה מקומות יש").fill("");
  await book.click();
  await ledTo(page,panel.getByLabel("כמה מקומות יש"),"מקומות");
  expect(sql(`select count(*) from group_sessions where coach_id='${coach.id}'`)).toBe("0");
});

test("booking a workout, a group and a length: what is missing is shown at its field",async({page})=>{
  const {coach,trainee,relationshipId:id}=await coachAndTrainee();
  sql(`insert into or_private.owner_grants(profile_id) values ('${coach.id}')`);
  await login(page,coach);
  await page.goto("/coach/calendar?new=1");
  const dialog=page.getByRole("dialog"),send=dialog.getByRole("button",{name:"קביעת האימון"});
  await dialog.getByRole("radio",{name:trainee.name}).click();
  await dialog.getByRole("radio",{name:"אחר"}).check();
  await dialog.getByLabel("כמה דקות").fill("");
  await send.click();
  await ledTo(page,dialog.getByLabel("שעה"),"שעה");
  await dialog.getByLabel("שעה").selectOption("10:00");
  await send.click();
  await ledTo(page,dialog.getByLabel("כמה דקות"),"דקות");
  expect(sql(`select count(*) from calendar_workouts where relationship_id='${id}'`)).toBe("0");
  await page.goto("/coach/settings/hours");
  const form=page.getByRole("form",{name:"אורך נוסף"});
  await form.getByRole("button",{name:"הוספה"}).click();
  await ledTo(page,form.getByLabel("אורך נוסף, בדקות"),"אורך נוסף");
});

test("measuring: an empty step leads to the number, and then to the side that is measured",async({page})=>{
  const {trainee}=await coachAndTrainee();
  await login(page,trainee);
  await page.goto("/app/progress?part=measure");
  const next=page.getByRole("button",{name:"הבא",exact:true}), value=page.locator("#ms-value");
  await next.click(); await ledTo(page,value,"למלא מספר, או ללחוץ על דילוג");
  for(const name of ["חזה","מותן","בטן","אגן","ירך"]) {await page.getByRole("button",{name:"דילוג"}).click(); await expect(page.getByRole("heading",{name})).toBeVisible();}
  await value.fill("55"); await next.click();
  await ledTo(page,page.getByRole("radio",{name:"ימין"}),/צריך לבחור תשובה.*באיזו רגל/);
  await reflow(page,"measuring, the side is missing");
});
