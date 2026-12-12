import {readFileSync} from "node:fs";
const sessions=new Map();
export async function authorizeScreen(page,origin,role) {
  if(role==="visitor") return;
  if(!/^http:\/\/127\.0\.0\.1:[0-9]+$/.test(origin)) throw Error("Verification requires loopback");
  if(sessions.has(role)) return page.context().addCookies(sessions.get(role));
  const {accounts}=JSON.parse(readFileSync(".review-credentials.local.json","utf8"));
  const user=accounts[{coach:"owner",trainee:"trainee_noa",newbie:"trainee_new"}[role]];
  await page.goto(origin+"/login");
  await page.locator("#email").fill(user.email);
  await page.locator("#password").fill(user.password);
  await page.locator("form button[type=submit].btn--primary").first().click();
  await page.waitForURL(/\/(app|coach|onboarding)(\/|$)/);
  sessions.set(role,await page.context().cookies());
}
