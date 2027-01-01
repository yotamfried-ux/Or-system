import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "./test";
import { auditState, reflow } from "../accessibility/check";
import { coachAndTrainee, laterTodayIso, login, rpc, sql, TZ, type Account } from "./fixtures";
import { measuredWeekly, member } from "./progress-fixtures";

// The four proposals approved on 2027-01-01: docs/design/trainee-2026-12/clarity.md
const shot = (page: Page, name: string) => process.env.CLARITY_SHOTS ? page.screenshot({ path: `${process.env.CLARITY_SHOTS}/${test.info().project.name}-${name}.png` }) : null;
const narrow = async (page: Page) => {
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 720 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  const box = (await page.getByRole("dialog").boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(320);
  await page.setViewportSize(size);
};

/** One workout today with each kind of effort. */
async function withEffort(coach: Account, rel: string) {
  const names = ["סקוואט מאמץ", "חתירה מאמץ", "פלאנק מאמץ", "גשר מאמץ"], ids = names.map(() => randomUUID()), program = randomUUID(), assignment = randomUUID(), calendar = randomUUID();
  for (const [i, id] of ids.entries()) await rpc(coach.client, "save_exercise_v1", { p_id: id, p_name: names[i], p_category: "רגליים", p_equipment: [], p_instructions: "", p_notes: "" });
  const sets = [[8.5, 8.5].map((rpe) => ({ reps: 8, reps_max: 12, rest_seconds: 60, rpe })), [7, 9].map((rpe) => ({ reps: 10, rest_seconds: 60, rpe })), [8, 8].map((rpe) => ({ seconds: 30, rest_seconds: 60, rpe })), [{ reps: 10, rest_seconds: 60 }]];
  await rpc(coach.client, "publish_program_v1", { p_id: program, p_name: "תוכנית מאמץ", p_expected_version: 0, p_workouts: [{ key: "A", name: "אימון מאמץ", classification: "full_body",
    groups: ids.map((exercise_id, i) => ({ type: "regular", exercises: [{ exercise_id, display_name: names[i], sets: sets[i] }] })) }] });
  await rpc(coach.client, "assign_program_v1", { p_id: assignment, p_program_id: program, p_program_version: 1, p_relationship_id: rel });
  await rpc(coach.client, "schedule_workout_v1", { p_id: calendar, p_assignment_id: assignment, p_workout_key: "A", p_scheduled_at: laterTodayIso(30), p_time_zone: TZ });
  return { names, calendar };
}

test("effort is said in words, in the program and in the workout, and a difference between sets is never hidden", async ({ page }) => {
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee();
  const { names, calendar } = await withEffort(coach, rel);
  await login(page, trainee);
  await page.goto("/app/program?part=workouts");
  const line = (name: string) => page.locator(".pr-ex li").filter({ hasText: name });
  await expect(line(names[0])).toContainText("2 סטים · 8–12 חזרות · RPE 8.5");
  await expect(line(names[1])).toContainText("RPE 7–9");
  await expect(line(names[2])).toContainText("30 שניות · RPE 8");
  await expect(line(names[3])).not.toContainText("RPE");
  const what = page.getByRole("button", { name: "מה זה RPE?" }), dialog = page.getByRole("dialog");
  await shot(page, "program");
  await what.click();
  await expect(dialog.getByRole("listitem")).toHaveCount(6); await expect(dialog.locator(".is-on")).toHaveCount(0);
  await auditState(page, "the scale of effort"); await narrow(page);
  await dialog.getByRole("button", { name: "הבנתי" }).click(); await expect(what).toBeFocused();

  await page.goto(`/app/workout/${calendar}`);
  await page.getByRole("button", { name: "התחלת אימון" }).click();
  const ex = (name: string) => page.locator(".wk-ex").filter({ hasText: name });
  const effort = (name: string) => ex(name).locator(".wk-effort");
  await expect(effort(names[0])).toContainText("RPE 8.5 · בסוף הסט יש כוח לעוד חזרה או שתיים");
  await expect(ex(names[0]).getByText(/RPE/)).toHaveCount(2); // the line and its hidden name, and not again beside each set
  await expect(effort(names[1])).toContainText("RPE 7–9 · המאמץ שונה בין הסטים");
  await expect(ex(names[1]).getByText("RPE 7, בסוף הסט יש כוח לעוד 3 חזרות בערך")).toBeVisible();
  await expect(ex(names[1]).getByText("RPE 9, בסוף הסט יש כוח לעוד חזרה אחת בערך")).toBeVisible();
  await expect(effort(names[2])).toContainText("RPE 8 · מאמץ של 8 מתוך 10");
  await expect(effort(names[3])).toHaveCount(0);
  await shot(page, "workout");
  await auditState(page, "a workout with effort"); await reflow(page, "a workout with effort");
  await effort(names[1]).click();
  await expect(dialog.locator(".is-on b")).toHaveText(["9", "7"]);
  await shot(page, "scale");
  await page.keyboard.press("Escape"); await expect(effort(names[1])).toBeFocused();
  await effort(names[0]).click(); await expect(dialog).toContainText("8.5 הוא באמצע");
});

test("a message that was not confirmed has its own button, and is not written twice", async ({ page, context }) => {
  const { trainee, relationshipId: rel } = await coachAndTrainee();
  await login(page, trainee);
  await page.goto("/app/messages");
  const box = page.locator("#chat-body"), strip = page.locator(".chat__err"), again = page.getByRole("button", { name: "שליחה חוזרת" });
  const stored = () => sql(`select coalesce(string_agg(body,'|' order by created_at),'') from chat_messages where relationship_id='${rel}'`);
  await context.setOffline(true);
  await box.fill("הברך הרגישה טוב"); await page.getByRole("button", { name: "שליחה", exact: true }).click();
  await expect(strip).toContainText("אין אישור שההודעה נשלחה"); await expect(strip).toContainText("הטקסט נשמר כאן");
  await shot(page, "resend");
  await auditState(page, "a message without an answer"); await reflow(page, "a message without an answer");
  await again.click(); await expect(strip).toContainText("אין אישור שההודעה נשלחה"); // still offline: it says so again
  await context.setOffline(false);
  // Nothing is sent by itself. It arrives, but the answer is lost, and the next press does not repeat it.
  await page.route("**/app/messages", async (route) => {
    if (route.request().method() !== "POST" || !(route.request().postData() ?? "").includes("הברך")) return route.fallback();
    await route.fetch(); await route.abort(); await page.unroute("**/app/messages");
  });
  expect(stored()).toBe("");
  await again.click(); await expect.poll(stored).toBe("הברך הרגישה טוב"); await expect(strip).toContainText("אין אישור שההודעה נשלחה");
  await again.click(); await expect(strip).toHaveCount(0); await expect(box).toHaveValue(""); await expect(box).toBeFocused();
  await expect(page.locator(".chat__msg.is-mine")).toHaveCount(1); expect(stored()).toBe("הברך הרגישה טוב");
  // A text that was changed is another message, so the strip about the old one goes.
  await context.setOffline(true);
  await box.fill("שאלה"); await page.getByRole("button", { name: "שליחה", exact: true }).click(); await expect(strip).toBeVisible();
  await box.fill("שאלה אחרת"); await expect(strip).toHaveCount(0);
  await context.setOffline(false);
});

test("measures are taken in any order, and the round comes back to what is still open", async ({ page }) => {
  test.setTimeout(120000);
  const { trainee, relationshipId: id } = await coachAndTrainee();
  member(id); measuredWeekly(id, 1, 35);
  sql(`insert into trainee_preferences(relationship_id,leg,arm,hide_weight) values('${id}','right','right',true) on conflict(relationship_id) do update set leg='right',arm='right',hide_weight=true`);
  await login(page, trainee);
  await page.goto("/app/progress?part=measure");
  const value = page.locator("#ms-value"), h = (name: string) => page.getByRole("heading", { level: 2, name, exact: true }), dialog = page.getByRole("dialog");
  const all = page.getByRole("button", { name: /^כל המידות/ }), row = (name: string) => dialog.getByRole("button", { name: new RegExp("^" + name) });
  const save = async (v: string) => { await value.fill(v); await value.press("Enter"); };
  await expect(all).toHaveText("כל המידות · נשארו 7");
  await save("81.3"); await expect(h("חזה")).toBeVisible();
  await expect(all).toHaveText("כל המידות · נשארו 6");
  await value.fill("9"); // typed, and left for later
  await all.click();
  await expect(row("משקל")).toContainText("נשמר"); await expect(dialog).not.toContainText("81.3"); // the weight is hidden, also here
  await expect(row("חזה")).toContainText("הוקלד, עוד לא נשמר"); await expect(row("חזה")).toHaveAttribute("aria-current", "step");
  await expect(row("מותן")).toContainText("עוד לא נמדד");
  await shot(page, "measures"); await auditState(page, "all the measures"); await narrow(page);
  await row("ירך ימין").click();
  await expect(h("ירך ימין")).toBeVisible(); await expect(value).toBeFocused(); await expect(value).toHaveValue("");
  await save("56"); await expect(h("זרוע ימין")).toBeVisible();
  await page.getByRole("button", { name: "דילוג" }).click();
  await expect(h("חזה")).toBeVisible(); await expect(value).toHaveValue("9"); // around to the first one that is open
  await save("90"); await expect(h("מותן")).toBeVisible();
  await save("71"); await expect(h("בטן")).toBeVisible(); await save("80"); await expect(h("אגן")).toBeVisible();
  await expect(all).toHaveText("כל המידות · נשארה אחת");
  await all.click(); await expect(row("ירך ימין")).toContainText("56 ס״מ"); await expect(row("זרוע ימין")).toContainText("דולג");
  await page.keyboard.press("Escape"); await expect(all).toBeFocused();
  await value.fill("95"); await page.getByRole("button", { name: "סיום", exact: true }).click();
  await expect(page.getByRole("heading", { name: "המדידה נשמרה" })).toBeFocused();
  // What was skipped can still be taken from the end.
  await all.click(); await row("זרוע ימין").click(); await expect(h("זרוע ימין")).toBeVisible(); await expect(value).toBeFocused();
  await save("27"); await expect(page.getByRole("heading", { name: "המדידה נשמרה" })).toBeFocused(); await expect(all).toHaveCount(0);
  expect(JSON.parse(sql(`select circumferences_cm::text from progress_metrics where relationship_id='${id}' and measured_on=or_private.today()`))).toEqual({ chest: 90, waist: 71, abdomen: 80, hips: 95, thigh: 56, arm: 27 });
});
