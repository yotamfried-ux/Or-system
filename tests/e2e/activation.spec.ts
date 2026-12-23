import {expect,test} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {createAccount,rpc,sql} from "./fixtures";
import {signed} from "../../src/server/credentials.mjs";

test("invitation requires mailbox control, activation is single-use and reset revokes login",async({page})=>{
  const coach=await createAccount("coach","מאמנת בדיקה",true);
  const email=randomUUID()+"@e2e.or.test";
  const {token}=await rpc<{token:string}>(coach.client,"create_invitation_v1",{p_email:email});
  await page.goto("/join?token="+token);
  await page.locator('[name=email]').fill(email);
  await page.getByRole("button",{name:"בקשת קישור לאימות הכתובת"}).click();
  await expect(page.getByRole("status").filter({hasText:"בקשת האימות"})).toBeVisible();
  const request=()=>sql(`select r.id from auth.password_reset_tokens r join auth.users u on u.id=r.user_id where u.email='${email}' and used_at is null`);
  const link=()=>"/auth/callback#code="+signed("recovery",request());
  const password=randomUUID();
  async function change(url:string,value:string) {
    await page.goto(url);
    await page.locator("#password").fill(value);
    await page.locator("#confirm").fill(value);
    await page.getByRole("button",{name:/^(הפעלת החשבון|שמירת הסיסמה)$/}).click();
  }
  const activation=link();
  expect(sql(`select count(*) from auth.users where email='${email}' and email_confirmed_at is not null`)).toBe("0");
  await change(activation,password);
  await page.waitForURL("**/onboarding?welcome=1");
  await page.context().clearCookies();
  await page.goto(activation);
  await expect(page.getByRole("heading",{name:"הקישור כבר לא בתוקף"})).toBeVisible();
  await expect(page.locator("#password")).toHaveCount(0);
  await page.goto("/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button",{name:"כניסה",exact:true}).click();
  await page.waitForURL("**/onboarding");
  const cookie=(await page.context().cookies()).find(c=>c.name==="or_session");
  expect(cookie?.httpOnly).toBe(true);
  await page.context().clearCookies();
  await page.goto("/reset");
  await page.locator("[name=email]").fill(email);
  await page.getByRole("button", { name: "שליחת קישור" }).click();
  await expect(page.getByRole("status").filter({hasText:"נשלח אליה קישור"})).toBeVisible();
  await change(link(),randomUUID());
  await page.waitForURL("**/onboarding");
  expect(sql(`select count(*) from auth.sessions s join auth.users u on u.id=s.user_id where u.email='${email}' and revoked_at is null`)).toBe("1");
});
