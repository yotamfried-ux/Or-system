import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { begin, instrument } from "./ux";
import { coachAndTrainee, login, rpc, sql, workoutToday } from "./fixtures";

// UX efficiency measurement (frozen corpus docs/frontend/evaluation/task-corpus.json).
// Counts real input events in the browser between task start and the authoritative
// end condition (asserted in the DB). Times are AUTOMATED execution times, not human times.
test("U01 start today's workout", async ({ page }) => {
  await instrument(page);
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  const w = await workoutToday(coach, relationshipId);
  await login(page, trainee);
  const end = await begin(page);
  await page.getByRole("button", { name: /התחלת אימון/ }).click();
  await page.waitForURL(`**/app/workout/${w.calendarId}`);
  expect(sql(`select count(*) from workout_sessions where calendar_workout_id='${w.calendarId}'`)).toBe("1");
  await end("U01", "trainee");
});

test("U05 finish a workout with all sets done", async ({ page }) => {
  await instrument(page);
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  const w = await workoutToday(coach, relationshipId);
  await rpc(trainee.client, "open_workout_v1", { p_calendar_workout_id: w.calendarId });
  await login(page, trainee);
  await page.goto(`/app/workout/${w.calendarId}`);
  await expect(page.getByRole("heading", { name: "סקוואט בדיקה" })).toBeVisible();
  const end = await begin(page);
  for (let i = 0; i < 4; i++) { await page.getByRole("button", { name: /^בוצע\?/ }).first().click(); await expect(page.getByRole("status").filter({ hasText: "נשמר בשרת" }).first()).toBeVisible(); }
  await page.getByRole("button", { name: "סיום אימון" }).click();
  await page.getByRole("button", { name: "סיום ושמירה" }).click();
  await expect(page.getByRole("status").filter({ hasText: "האימון נשמר כמושלם" })).toBeVisible();
  expect(sql(`select state from workout_sessions where calendar_workout_id='${w.calendarId}'`)).toBe("completed");
  await end("U05", "trainee", { note: "4 sets in fixture; includes 4 set confirmations + finish + confirm" });
});

test("U17 invite a new trainee", async ({ page }) => {
  await instrument(page);
  const { coach } = await coachAndTrainee();
  await login(page, coach);
  const email = `new.${randomUUID().slice(0, 8)}@e2e.or.test`;
  const q = `select count(*) from or_private.invitations where coach_id='${coach.id}'`;
  const before = Number(sql(q)); // the fixture already created one invitation for the existing trainee
  const end = await begin(page);
  await page.getByRole("link", { name: "הזמנת מתאמנת" }).click();
  await page.getByLabel("אימייל של המתאמנת").pressSequentially(email);
  await page.getByRole("button", { name: "יצירת הזמנה" }).click();
  await expect(page.getByText("ההזמנה נוצרה")).toBeVisible();
  expect(Number(sql(q))).toBe(before + 1);
  await end("U17", "coach");
});

test("U18 build, publish and assign a one-exercise program", async ({ page }) => {
  await instrument(page);
  const { coach, relationshipId } = await coachAndTrainee();
  await rpc(coach.client, "save_exercise_v1", { p_id: randomUUID(), p_name: "לחיצת כתפיים בדיקה", p_category: "כתפיים", p_equipment: [], p_instructions: "", p_notes: "" });
  await login(page, coach);
  const end = await begin(page);
  await page.goto("/coach/programs"); // first navigation: rail link (counted as a click on mobile via "עוד")
  await page.getByRole("link", { name: "תוכנית חדשה" }).click();
  await page.getByLabel("שם התוכנית").pressSequentially("תוכנית מדידה");
  await page.getByRole("button", { name: /לחיצת כתפיים בדיקה/ }).click();
  await page.getByLabel("שיוך אחרי פרסום").click();
  await page.getByLabel("שיוך אחרי פרסום").selectOption(relationshipId);
  await page.getByRole("button", { name: /פרסום גרסה 1/ }).click();
  await expect(page.getByText(/גרסה 1 פורסמה ושויכה/)).toBeVisible();
  expect(sql(`select count(*) from program_assignments where relationship_id='${relationshipId}'`)).toBe("1");
  await end("U18", "coach", { note: "default 3×10 sets accepted; first navigation to /coach/programs is counted as 1 nav (rail link)" });
});

test("T32 visitor sends an inquiry from the landing page", async ({ page }) => {
  await instrument(page);
  test.skip(sql(`select count(*) from landing_state where live_version_id is not null`) === "0", "landing not published in this stack");
  // Test isolation: the lead endpoint allows 5 inquiries per device per hour and every run shares 127.0.0.1;
  // remove only this test's own earlier synthetic leads ("פונה xxxx"), never other data.
  sql(`delete from landing_leads where name ~ '^פונה [0-9a-f]{4}$'`);
  await page.goto("/");
  const end = await begin(page);
  // Dec 12 landing: the form (when LEADS_ENABLED=on) sits inside the closing section #contact.
  await page.goto("/#contact");
  const name = `פונה ${randomUUID().slice(0, 4)}`;
  await page.getByLabel("שם").pressSequentially(name);
  await page.getByLabel("מספר טלפון").pressSequentially("050-1234567");
  await page.getByRole("button", { name: "שליחת פנייה" }).click();
  await expect(page.getByText("הפנייה התקבלה")).toBeVisible();
  expect(sql(`select count(*) from landing_leads where name='${name}'`)).toBe("1");
  await end("T32", "visitor");
});
