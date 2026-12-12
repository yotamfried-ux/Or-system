import { expect, test } from "@playwright/test";
import { coachAndTrainee, login, sql } from "./fixtures";

// Journey I (part): role separation, protected routes and logout, asserted against the server, not the UI alone.
test("signed-out visitors cannot open coach or trainee areas", async ({ page }) => {
  for (const path of ["/coach", "/coach/clients", "/app", "/app/progress", "/onboarding"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/login/);
  }
});

test("a trainee cannot reach coach pages and a coach cannot reach trainee pages", async ({ page, browser }) => {
  const { coach, trainee } = await coachAndTrainee();
  await login(page, trainee);
  await page.goto("/coach");
  await expect(page).not.toHaveURL(/\/coach(\/|$)/);
  await expect(page.locator("body")).not.toContainText("הלקוחות שלי");
  const api = await page.request.get("/api/v1/exports");
  expect([401, 403, 404, 405]).toContain(api.status());

  const ctx = await browser.newContext({ locale: "he-IL" });
  const coachPage = await ctx.newPage();
  await login(coachPage, coach);
  await coachPage.goto("/app/progress");
  await expect(coachPage).not.toHaveURL(/\/app\/progress/);
  await ctx.close();
});

test("logout revokes the server session, so the old cookie no longer works", async ({ page, context }) => {
  const { trainee } = await coachAndTrainee();
  await login(page, trainee);
  const cookie = (await context.cookies()).find((c) => c.name === "or_session");
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.sameSite).toBe("Lax");
  const before = sql(`select count(*) from auth.sessions where user_id='${trainee.id}' and revoked_at is null`);
  expect(Number(before)).toBeGreaterThan(0);
  await page.goto("/app/account");
  await page.getByRole("button", { name: "יציאה" }).click();
  await expect(page).toHaveURL(/\/login/);
  expect(sql(`select count(*) from auth.sessions where user_id='${trainee.id}' and revoked_at is null`)).toBe(String(Number(before) - 1));
  // Replay the stolen cookie in a fresh context: it must be rejected.
  await context.clearCookies();
  await context.addCookies([{ ...cookie!, expires: -1 === cookie!.expires ? undefined : cookie!.expires }]);
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login/);
});

test("wrong password and unknown e-mail give the same generic error", async ({ page }) => {
  const { trainee } = await coachAndTrainee();
  const messages: string[] = [];
  for (const email of [trainee.email, `nobody.${Date.now()}@e2e.or.test`]) {
    await page.goto("/login");
    await page.getByLabel("אימייל").fill(email);
    await page.getByLabel("סיסמה").fill("definitely-wrong-password-1!");
    await page.getByRole("button", { name: "כניסה" }).click();
    const alert = page.getByRole("alert");
    await expect(alert).toBeVisible();
    messages.push((await alert.innerText()).trim());
    await expect(page).toHaveURL(/\/login/);
  }
  expect(messages[0]).toBe(messages[1]);
});

test("an expired server session is rejected even though the cookie is still present", async ({ page }) => {
  const { trainee } = await coachAndTrainee();
  await login(page, trainee);
  await page.goto("/app");
  await expect(page).toHaveURL(/\/app/);
  sql(`update auth.sessions set not_after = now() - interval '1 minute' where user_id='${trainee.id}'`);
  await page.goto("/app/progress");
  await expect(page).toHaveURL(/\/login/);
});
