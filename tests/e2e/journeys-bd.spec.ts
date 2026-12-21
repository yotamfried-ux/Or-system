import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { coachAndTrainee, createAccount, ensureApprovedContent, login, rpc, sql, workoutToday } from "./fixtures";
import { signed } from "../../src/server/credentials.mjs";

// Journey B end to end in the browser: invitation → mailbox-verified activation → first sign-in → onboarding
// (details, health "no", terms) → one-time welcome message (BASIC) → guided walkthrough → first workout opens.
test("B: invited trainee activates, onboards, gets the welcome and walkthrough once, and reaches the first workout", async ({ page }) => {
  ensureApprovedContent();
  const coach = await createAccount("coach", "מאמנת בדיקה", true);
  const email = `b.${randomUUID().slice(0, 8)}@e2e.or.test`;
  const { token } = await rpc<{ token: string }>(coach.client, "create_invitation_v1", { p_email: email });

  await page.goto("/join?token=" + token);
  await page.locator("[name=email]").fill(email);
  await page.getByRole("button", { name: "בקשת קישור לאימות הכתובת" }).click();
  await expect(page.getByRole("status").filter({ hasText: "בקשת האימות" })).toBeVisible();
  const request = sql(`select r.id from auth.password_reset_tokens r join auth.users u on u.id=r.user_id where u.email='${email}' and used_at is null`);
  const password = `Act-${randomUUID()}`;
  await page.goto("/auth/callback#code=" + signed("recovery", request));
  await page.locator("#password").fill(password);
  await page.locator("#confirm").fill(password);
  await expect(page.getByRole("heading", { name: "ברוכים הבאים! בוחרים סיסמה לחשבון" })).toBeVisible();
  await page.getByRole("button", { name: "הפעלת החשבון" }).click();
  await page.waitForURL("**/login?activated=1");

  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "כניסה", exact: true }).click();
  await page.waitForURL("**/onboarding");
  const relationshipId = sql(`select r.id from coach_trainees r join auth.users u on u.id=r.trainee_id where u.email='${email}'`);
  expect(relationshipId).toMatch(/^[0-9a-f-]{36}$/);

  await fillOnboarding(page);
  await page.waitForURL("**/app");
  expect(sql(`select (completed_at is not null)::text from onboarding where relationship_id='${relationshipId}'`)).toBe("true");

  // Welcome message: tier-specific (BASIC), with the single source of response hours (V2: Sun–Thu 10:00–22:00, Fri until 14:00).
  const welcome = page.locator("section").filter({ has: page.getByRole("button", { name: "הבנתי, נתחיל" }) });
  await expect(welcome).toBeVisible();
  await expect(welcome).toContainText("10:00");
  await expect(welcome).toContainText("22:00");
  await expect(welcome).toContainText("14:00");
  await expect(welcome).not.toContainText("09:00");
  await welcome.getByRole("button", { name: "הבנתי, נתחיל" }).click();
  await expect.poll(() => sql(`select coalesce((select welcome_seen::text from trainee_preferences where relationship_id='${relationshipId}'),'none')`)).toBe("true");

  // Guided walkthrough: 4 steps, then finished; not shown again.
  await expect(page.getByText("1 מתוך 4")).toBeVisible();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "הבא" }).click();
  await expect(page.getByText("4 מתוך 4")).toBeVisible();
  await page.getByRole("button", { name: "סיום" }).click();
  await expect.poll(() => sql(`select tour_seen::text from trainee_preferences where relationship_id='${relationshipId}'`)).toBe("true");
  await page.reload();
  await expect(page.getByRole("button", { name: "הבנתי, נתחיל" })).toHaveCount(0);
  await expect(page.getByText("1 מתוך 4")).toHaveCount(0);

  // The coach publishes and schedules the first workout; it appears on the trainee's home and opens.
  const w = await workoutToday(coach, relationshipId);
  await page.reload();
  await expect(page.getByRole("heading", { name: "אימון בדיקה A" })).toBeVisible();
  await page.getByRole("button", { name: /התחלת אימון/ }).click();
  await page.waitForURL(`**/app/workout/${w.calendarId}`);
  await expect(page.getByRole("heading", { name: "סקוואט בדיקה" })).toBeVisible();
  expect(sql(`select count(*) from workout_sessions where calendar_workout_id='${w.calendarId}'`)).toBe("1");
});

// Journey D: a trainee completes a workout and the coach's Today dashboard reflects it (week matrix + KPI), not just the DB.
test("D: trainee completes a workout and the coach dashboard updates", async ({ browser }) => {
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  const w = await workoutToday(coach, relationshipId);

  const coachPage = await (await browser.newContext()).newPage();
  await login(coachPage, coach);
  await coachPage.goto("/coach");
  const row = coachPage.locator("table.wm tbody tr").filter({ hasText: trainee.name });
  await expect(row.locator(".wm-total")).toHaveText("0/1");

  const tPage = await (await browser.newContext()).newPage();
  await login(tPage, trainee);
  await tPage.getByRole("button", { name: /התחלת אימון/ }).click();
  await tPage.waitForURL(`**/app/workout/${w.calendarId}`);
  for (let i = 0; i < 4; i++) { await tPage.getByRole("button", { name: /^בוצע\?/ }).first().click(); await expect(tPage.getByRole("status").filter({ hasText: "נשמר בשרת" }).first()).toBeVisible(); }
  await tPage.getByRole("button", { name: "סיום אימון" }).click();
  await tPage.getByRole("button", { name: "סיום ושמירה" }).click();
  await expect(tPage.getByRole("status").filter({ hasText: "האימון נשמר כמושלם" })).toBeVisible();
  await expect.poll(() => sql(`select state from calendar_workouts where id='${w.calendarId}'`)).toBe("completed");

  await coachPage.reload();
  await expect(row.locator(".wm-total")).toHaveText("1/1");
  await expect(row.locator("td.is-today .sr-only")).toHaveText("בוצע");
  // The trainee's profile shows the completed workout to the coach.
  await coachPage.goto(`/coach/clients/${relationshipId}?tab=training`);
  await expect(coachPage.getByText("אימון בדיקה A").first()).toBeVisible();
});

async function fillOnboarding(page: Page) {
  for (const [id, value] of Object.entries({ full_name: "מתאמנת חדשה", age_years: "31", phone: "050-0000000", city: "חיפה", preferred_address: "את", motivation: "לחזור לשגרה", daily_routine: "עבודה ואימון בערב", previous_experience: "מעט", priorities: "שגרה", success_criteria: "התמדה", consistency: "זמן קבוע" })) {
    await page.locator("#ob-" + id).fill(value);
  }
  for (const [id, value] of Object.entries({ tier: "basic", wpw: "3", min: "45", loc: "gym" })) await page.locator("#ob-" + id).selectOption(value);
  for (const group of await page.locator("fieldset.hf-q").all()) await group.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: "שמירה והמשך" }).click();
  const qs = page.locator("fieldset.hf-q");
  await expect(qs.first()).toBeVisible();
  for (let i = 0; i < await qs.count(); i++) await qs.nth(i).getByRole("radio", { name: "לא", exact: true }).check();
  await page.getByRole("button", { name: "חתימה על ההצהרה" }).click();
  await expect(page.getByRole("status").filter({ hasText: "יש הצהרת בריאות בתוקף" })).toBeVisible();
  await page.getByRole("button", { name: "המשך לתקנון" }).click();
  const agreement = page.locator('input[type="checkbox"][required]');
  await expect(agreement).toBeVisible();
  await agreement.check();
  await expect(agreement).toBeChecked();
  await page.getByRole("button", { name: "קראתי ומאשר/ת את התקנון" }).click();
  await expect(page.getByRole("status").filter({ hasText: "התקנון אושר" })).toBeVisible();
  await page.getByRole("button", { name: "סיום והתחלה" }).click();
}

