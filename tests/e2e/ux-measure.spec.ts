import { randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { coachAndTrainee, login, rpc, sql, workoutToday } from "./fixtures";

// UX efficiency measurement (frozen corpus docs/frontend/evaluation/task-corpus.json).
// Counts real input events in the browser between task start and the authoritative
// end condition (asserted in the DB). Times are AUTOMATED execution times, not human times.
const OUT = "docs/frontend/evidence/raw/ux-measurements.jsonl";

async function instrument(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __ux: { clicks: number; keys: number; scrolls: number } };
    w.__ux = JSON.parse(sessionStorage.getItem("__ux") ?? '{"clicks":0,"keys":0,"scrolls":0}');
    const save = () => sessionStorage.setItem("__ux", JSON.stringify(w.__ux));
    addEventListener("pointerdown", () => { w.__ux.clicks++; save(); }, true);
    addEventListener("keydown", (e) => { if (e.key.length === 1 || ["Enter", "Backspace", "Tab"].includes(e.key)) { w.__ux.keys++; save(); } }, true);
    let last = 0; addEventListener("wheel", () => { const t = Date.now(); if (t - last > 400) { w.__ux.scrolls++; save(); } last = t; }, { capture: true, passive: true });
  });
}
async function begin(page: Page) {
  await page.evaluate(() => { sessionStorage.setItem("__ux", '{"clicks":0,"keys":0,"scrolls":0}'); (window as unknown as { __ux: object }).__ux = { clicks: 0, keys: 0, scrolls: 0 }; });
  let navs = 0; const onNav = (f: { parentFrame(): unknown }) => { if (!f.parentFrame()) navs++; };
  page.on("framenavigated", onNav as never);
  const t0 = Date.now();
  return async (task: string, role: string, extra: Record<string, unknown> = {}) => {
    const c = await page.evaluate(() => (window as unknown as { __ux: { clicks: number; keys: number; scrolls: number } }).__ux);
    page.off("framenavigated", onNav as never);
    const row = { task, role, project: test.info().project.name, viewport: page.viewportSize(), clicks: c.clicks, keys: c.keys, scrolls: c.scrolls, navigations: navs, automatedMs: Date.now() - t0, errors: 0, retries: 0, outcome: "verified_in_db", measuredAt: new Date().toISOString(), ...extra };
    mkdirSync("docs/frontend/evidence/raw", { recursive: true });
    appendFileSync(OUT, JSON.stringify(row) + "\n");
    return row;
  };
}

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
  await page.goto("/");
  const end = await begin(page);
  await page.getByRole("link", { name: /לשיחת היכרות/ }).first().click();
  const name = `פונה ${randomUUID().slice(0, 4)}`;
  await page.getByLabel("שם").pressSequentially(name);
  await page.getByLabel("מספר טלפון").pressSequentially("050-1234567");
  await page.getByRole("button", { name: "שליחת פנייה" }).click();
  await expect(page.getByText("הפנייה התקבלה")).toBeVisible();
  expect(sql(`select count(*) from landing_leads where name='${name}'`)).toBe("1");
  await end("T32", "visitor");
});
