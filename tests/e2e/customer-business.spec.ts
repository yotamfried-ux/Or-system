import {test,expect} from "./test";
import {randomUUID} from "node:crypto";
import {admin,rpc,sql,coachAndTrainee,login} from "./fixtures";
import { unfold } from "./coach-ui";

test("customer contact corrections preserve login and a stale editor cannot overwrite them",async({page})=>{
  const {coach,trainee,relationshipId:id}=await coachAndTrainee();
  await rpc(admin,"grant_owner_v1",{p_profile_id:coach.id});
  await login(page,coach);
  const other=await page.context().newPage();
  const path="/coach/clients/"+id+"?tab=membership";
  await Promise.all([page.goto(path),other.goto(path)]);
  const contact=randomUUID()+"@example.invalid";
  await unfold(other,"פרטי קשר");
  await other.locator("#cc-c").fill("ירושלים");
  await unfold(page,"פרטי קשר");
  await page.locator("#cc-e").fill(contact);
  await page.getByRole("button",{name:"שמירת פרטי קשר"}).click();
  await expect(page.getByText("פרטי הקשר עודכנו.")).toBeVisible();
  await other.getByRole("button",{name:"שמירת פרטי קשר"}).click();
  await expect(other.getByText(/הנתונים השתנו בינתיים/)).toBeVisible();
  await other.close();
  await page.reload();
  await expect(page.locator("#cc-e")).toHaveValue(contact);
  expect(sql(`select email from auth.users where id='${trainee.id}'`)).toBe(trainee.email);
  expect(sql(`select count(*) from public.health_declarations where relationship_id='${id}'`)).toBe("1");
});

test("Israel summer booking restriction, lifting and payment pagination",async({page})=>{
  const {coach,relationshipId:id}=await coachAndTrainee();
  await rpc(admin,"grant_owner_v1",{p_profile_id:coach.id});
  await login(page,coach);
  sql(`insert into public.payment_records(id,relationship_id,amount_minor,currency,method,received_on,recorded_by,request)
    select gen_random_uuid(),'${id}',1250,'ILS','cash',or_private.today()-n,'${coach.id}',jsonb_build_object('n',n) from generate_series(1,21) n`);
  await page.goto("/coach/clients/"+id+"?tab=membership");
  await unfold(page,"הגבלות הזמנה");
  await page.locator("#rst-r").fill("הגבלת בדיקה");
  await page.locator("#rst-e").fill("2030-07-10");
  await page.getByLabel("הרשמה לקבוצה",{exact:true}).check();
  await page.getByRole("button",{name:"הגבלת הזמנה",exact:true}).click();
  await expect(page.getByText(/הגבלה פעילה/)).toBeVisible();
  expect(sql(`select count(*) from public.booking_restrictions where relationship_id='${id}' and ends_at='2030-07-10 21:00Z' and actions=array['group_enroll','schedule']`)).toBe("1");
  await page.getByRole("button",{name:"שחרור הגבלה"}).click();
  await expect(page.getByText("אין הגבלות הזמנה פעילות.")).toBeVisible();
  await page.reload();
  await unfold(page,"הגבלות הזמנה");
  await expect(page.getByText("אין הגבלות הזמנה פעילות.")).toBeVisible();
  const rows=page.locator("section[aria-labelledby=cpay-t] .rp-money > li");
  await expect(rows).toHaveCount(20);
  await page.getByRole("navigation",{name:"עמודי תשלומים"}).getByText("הבא").click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("12.50");
});
