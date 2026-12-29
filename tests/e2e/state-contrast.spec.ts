import { expect, test } from "./test";
import type { Page } from "./test";
import { randomUUID } from "node:crypto";
import { admin, coachAndTrainee, login, rpc, sql, workoutToday } from "./fixtures";
import { causes, stateContrast } from "../accessibility/states";

/** Everything that can be pressed stays readable under a pointer, with the keyboard and while it is pressed. */
async function readable(page: Page, paths: [string, string, ((page: Page) => Promise<unknown>)?][]) {
  const found: string[] = [];
  for (const [label, path, open] of paths) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => { document.querySelectorAll("details").forEach((d) => { d.open = true; }); });
    if (open) { await open(page); await expect(page.getByRole("dialog")).toBeVisible(); }
    found.push(...causes(await stateContrast(page, label)), ...causes(await stateContrast(page, label, true)));
  }
  expect(found, "text that is hard to read in some state").toEqual([]);
}

test("coach pages", async ({ page }) => {
  test.setTimeout(400_000);
  const { coach, trainee, relationshipId: id } = await coachAndTrainee();
  await rpc(admin, "grant_owner_v1", { p_profile_id: coach.id });
  sql(`insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months,status) values('${id}','basic',or_private.today()-85,or_private.today()+5,3,'active')`);
  const w = await workoutToday(coach, id);
  await rpc(trainee.client, "report_pain_v1", { p_relationship_id: id, p_calendar_workout_id: w.calendarId, p_notes: "כאב בברך", p_operation_id: randomUUID() });
  await rpc(trainee.client, "send_chat_message_v1", { p_relationship_id: id, p_client_message_id: randomUUID(), p_body: "אפשר להחליף תרגיל?", p_mentions: [] });
  await login(page, coach);
  await readable(page, [["home", "/coach"], ["clients", "/coach/clients"], ["invite", "/coach/clients", (p) => p.getByRole("button", { name: "הזמנת מתאמנת" }).click()], ["card", `/coach/clients/${id}`], ["card training", `/coach/clients/${id}?tab=training`],
    ["card tracking", `/coach/clients/${id}?tab=tracking`], ["card membership", `/coach/clients/${id}?tab=membership`], ["messages", "/coach/messages"], ["thread", `/coach/messages/${id}`]]);
});

test("coach tools", async ({ page }) => {
  test.setTimeout(400_000);
  const { coach, relationshipId: id } = await coachAndTrainee();
  await rpc(admin, "grant_owner_v1", { p_profile_id: coach.id });
  const w = await workoutToday(coach, id);
  await login(page, coach);
  await readable(page, [["month", "/coach/calendar"], ["week", "/coach/calendar?view=week"], ["day", "/coach/calendar?view=day"], ["booking", `/coach/calendar?new=1&rel=${id}`, async () => {}], ["programs", "/coach/programs"], ["program", `/coach/programs/${w.programId}`],
    ["program for", `/coach/programs/for/${id}`], ["exercises", "/coach/programs/exercises"], ["reports", "/coach/reports"], ["export", "/coach/reports", (p) => p.getByRole("button", { name: "ייצוא לאקסל" }).click()], ["settings", "/coach/settings"], ["hours", "/coach/settings/hours"], ["prices", "/coach/settings/prices"],
    ["leads", "/coach/settings/leads"], ["account", "/coach/account"], ["more", "/coach/more"]]);
});

test("trainee pages", async ({ page }) => {
  test.setTimeout(400_000);
  const { coach, trainee, relationshipId: id } = await coachAndTrainee();
  sql(`insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months,status) values('${id}','basic',or_private.today()-5,or_private.today()+85,3,'active')`);
  const w = await workoutToday(coach, id);
  await rpc(coach.client, "send_chat_message_v1", { p_relationship_id: id, p_client_message_id: randomUUID(), p_body: "איך היה?", p_mentions: [] });
  await login(page, trainee);
  await readable(page, [["app", "/app"], ["app calendar", "/app/calendar"], ["app messages", "/app/messages"], ["progress", "/app/progress"], ["app account", "/app/account"],
    ["privacy", "/app/account/privacy"], ["health", "/app/account/health"], ["workout", `/app/workout/${w.calendarId}`]]);
});

test("public pages", async ({ page }) => {
  test.setTimeout(300_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await readable(page, [["landing", "/"], ["online", "/online"], ["login", "/login"], ["register", "/register"], ["reset", "/reset"]]);
});
