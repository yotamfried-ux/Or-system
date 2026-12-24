import {type Locator,type Page} from "@playwright/test";
import {expect,test} from "./test";
import {coachAndTrainee,login,sql} from "./fixtures";
import {reflow} from "../accessibility/check";

// One rule on every screen: a press never fails silently. It leads to the first missing field and on to the next one.
const guide=(page:Page)=>page.locator("[data-required-guide]");
async function ledTo(page:Page,field:Locator,text:string|RegExp) {
  await expect(guide(page)).toContainText(text);
  await expect(field).toBeFocused();
  await expect(field).toBeInViewport();
}

test("joining: every missing answer is shown in turn, and the form goes on when all are filled",async({page})=>{
  test.setTimeout(90000);
  const {trainee,relationshipId}=await coachAndTrainee({onboarded:false});
  await login(page,trainee);
  await page.goto("/onboarding");
  const save=page.getByRole("button",{name:"שמירה והמשך"}).first();
  await save.click();
  await ledTo(page,page.locator("#ob-birth_date"),/שדה חובה.*תאריך לידה/);
  await expect(guide(page)).toContainText(/נשארו \d+ שדות/);
  await expect(page.locator("#ob-birth_date")).toHaveAttribute("aria-invalid","true");
  await reflow(page,"required fields guide");
  await page.locator("#ob-birth_date").fill("1995-06-15");
  await expect(page.locator("#ob-birth_date")).not.toHaveAttribute("aria-invalid","true");
  await ledTo(page,page.locator("#ob-birth_date"),"טלפון");
  await page.locator("#ob-birth_date").fill("");
  await expect(guide(page)).toContainText("תאריך לידה");
  await page.locator("#ob-birth_date").fill("1995-06-15");
  for(const [id,value] of Object.entries({phone:"0501234567",city:"חיפה",preferred_address:"את",motivation:"סיבה",daily_routine:"שגרה",previous_experience:"רקע"})) await page.locator("#ob-"+id).fill(value);
  await save.click();
  await ledTo(page,page.locator("#ob-tier"),/מסלול|תוכנית|ליווי/);
  await page.locator("#ob-tier").selectOption("basic");
  await guide(page).getByRole("button",{name:"לשדה הבא"}).click();
  const groups=page.locator("fieldset.hf-q");
  await ledTo(page,groups.first().getByRole("checkbox").first(),"צריך לבחור לפחות אפשרות אחת");
  for(const g of await groups.all()) await g.getByRole("checkbox").first().check();
  for(const [id,value] of Object.entries({wpw:"3",min:"45",loc:"gym"})) await page.locator("#ob-"+id).selectOption(value);
  await expect(guide(page)).toContainText("כל שדות החובה מלאים");
  await guide(page).getByRole("button",{name:"שמירה והמשך"}).click();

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
  await guide(page).getByRole("button",{name:"סגירת ההנחיה"}).click();
  await expect(guide(page)).toHaveCount(0);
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
  await expect(dialog.locator("[data-required-guide]")).toBeVisible();
  await guide(page).getByRole("button",{name:"סגירת ההנחיה"}).click();
  await expect(dialog).toBeVisible();
  await page.goto("/coach/programs/new");
  await page.locator("#pname").fill("");
  await page.getByRole("button",{name:/פרסום גרסה/}).click();
  await ledTo(page,page.locator("#pname"),"שם התוכנית");
  await page.locator("#pname").fill("תוכנית");
  await page.getByRole("button",{name:/פרסום גרסה/}).click();
  await ledTo(page,page.locator("#libq"),"צריך להוסיף תרגיל");
  await page.goto("/coach/clients/"+id+"?tab=membership");
  const limit=page.getByRole("button",{name:"הגבלת הזמנה"});
  if(await limit.count()) { await limit.click(); await ledTo(page,page.locator("#rst-r"),"סיבת הגבלת הזמנות"); }
});
