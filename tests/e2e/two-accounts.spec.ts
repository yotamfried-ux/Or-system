import { auditState, reflow } from "../accessibility/check";
import { coachAndTrainee, login, sql, type Account } from "./fixtures";
import { expect, test, type Page } from "./test";

const signIn = async (page: Page, a: Account) => {
  await page.getByLabel("אימייל").fill(a.email);
  await page.getByLabel("סיסמה").fill(a.password);
  await page.getByRole("button", { name: "כניסה", exact: true }).click();
};

test("the coach and a trainee stay signed in side by side in one browser", async ({ page }, info) => {
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  await login(page, coach);
  await page.goto("/login?area=trainee");
  await signIn(page, trainee);
  await page.waitForURL("**/app");

  // Every button of the coach area stays in the coach area, although the trainee signed in last.
  await page.goto("/coach");
  const nav = page.locator("nav:visible").filter({ has: page.getByRole("link", { name: "הודעות" }) }).first();
  const mobile = info.project.name === "mobile";
  for (const link of mobile ? ["לקוחות", "תוכניות", "לוח שנה", "הודעות", "היום"] : ["לקוחות", "הודעות", "היום שלי"]) {
    await nav.getByRole("link", { name: link }).first().click();
    await page.waitForLoadState("networkidle");
    expect(new URL(page.url()).pathname, link).toMatch(/^\/coach(\/|$)/);
  }
  await page.goto(`/coach/clients/${relationshipId}`);
  await expect(page.locator("h1")).toContainText(trainee.name);
  await page.reload();
  expect(new URL(page.url()).pathname).toBe(`/coach/clients/${relationshipId}`);
  await page.goto("/app/progress");
  expect(new URL(page.url()).pathname).toBe("/app/progress");

  // Each area hears about its own messages only.
  sql(`insert into notifications(recipient_id,relationship_id,kind,dedupe_key,urgency) values('${coach.id}','${relationshipId}','chat_message','side','normal')`);
  await page.goto("/app");
  await page.waitForResponse((r) => r.url().endsWith("/api/v1/messages") && r.ok()).catch(() => null);
  await expect(page.locator(".nav-new:visible")).toHaveCount(0);
  await page.goto("/coach");
  await expect(page.locator(".nav-new:visible").first()).toBeVisible();

  // Leaving one account leaves the other alone.
  await page.goto("/coach/account");
  await page.getByRole("button", { name: /^(התנתקות|יציאה)/ }).first().click();
  await page.waitForURL((u) => !u.pathname.startsWith("/coach"));
  await page.goto("/app");
  expect(new URL(page.url()).pathname).toBe("/app");
  await page.goto("/coach");
  expect(new URL(page.url()).pathname).toBe("/login");
  await expect(page.locator("main")).toContainText(/חשבון/);
  await auditState(page, "/login beside another account");
  await signIn(page, coach);
  await page.waitForURL("**/coach");
});

test("one account never opens the other area", async ({ page }) => {
  const { trainee } = await coachAndTrainee();
  await login(page, trainee);
  await page.goto("/coach");
  expect(new URL(page.url()).pathname).not.toMatch(/^\/coach/);
  expect((await page.request.get("/app?area=coach")).url()).not.toContain("/coach");
});

test("the name given while joining reaches the greeting and the account, and the menu sits by the logo", async ({ page }, info) => {
  const { trainee, relationshipId } = await coachAndTrainee();
  sql(`update profiles set display_name=null where id='${trainee.id}'`);
  sql(`update onboarding set full_name='יונתן ישראלי',preferred_address='יוני' where relationship_id='${relationshipId}'`);
  expect(sql(`select display_name from profiles where id='${trainee.id}'`)).toBe("יונתן ישראלי");
  await login(page, trainee);
  await page.goto("/app");
  await expect(page.locator("h1")).toContainText("יוני");
  if (info.project.name === "desktop") {
    const logo = (await page.locator(".tnav").locator("xpath=..").locator("a").first().boundingBox())!, first = (await page.locator(".tnav a").first().boundingBox())!;
    expect(logo.x - (first.x + first.width), "gap between the logo and the first item").toBeLessThan(80);
    expect(first.x).toBeGreaterThan(700);
  }
  await page.goto("/app/account");
  await expect(page.getByLabel("שם מלא")).toHaveValue("יונתן ישראלי");
  await expect(page.locator("#factor"), "no second step is pushed on a trainee").toHaveCount(0);
  await expect(page.locator("#quick")).toBeVisible();
  await auditState(page, "/app/account");
  await reflow(page, "/app/account");
  await page.getByLabel("שם מלא").fill("יונתן כהן");
  await page.locator("form").filter({ has: page.getByLabel("שם מלא") }).getByRole("button").first().click();
  await expect.poll(() => sql(`select display_name||'|'||(select full_name from onboarding where relationship_id='${relationshipId}') from profiles where id='${trainee.id}'`)).toBe("יונתן כהן|יונתן כהן");
});
