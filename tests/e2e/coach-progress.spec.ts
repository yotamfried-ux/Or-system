import { expect, test } from "./test";
import { auditState, reflow } from "../accessibility/check";
import { coachAndTrainee, extraRoster, login, rpc, sql, workoutToday } from "./fixtures";
import { synthetic } from "../../scripts/verify/fixture.mjs";
import { randomUUID } from "node:crypto";

test("what a trainee fills in reaches the coach: numbers, change, attendance and the words", async ({ page }) => {
  test.setTimeout(120_000);
  const { coach, trainee, relationshipId: id } = await coachAndTrainee();
  const [other] = extraRoster(coach, 1), stranger = await coachAndTrainee();
  const { assignmentId } = await workoutToday(coach, id);
  sql(`insert into calendar_workouts(id,relationship_id,assignment_id,workout_key,scheduled_at,time_zone,state)
      select gen_random_uuid(),'${id}','${assignmentId}','A',now()-n*interval '3 days','Asia/Jerusalem',case when n<4 then 'completed' else 'planned' end from generate_series(1,4) n;
    insert into progress_metrics(relationship_id,measured_on,weight_kg,circumferences_cm,note) values
      ('${id}',or_private.today()-30,64,'{"waist":73}',null),('${id}',or_private.today()-1,62.5,'{"waist":71.5}','ישנתי טוב השבוע');`);
  await login(page, coach);

  // It opens on whoever has something new.
  await page.goto("/coach/progress");
  const picker = page.getByLabel("מתאמן או מתאמנת"), shown = page.getByRole("region", { name: `ההתקדמות של ${trainee.name}` });
  await expect(picker).toHaveValue(id);
  await expect(shown).toContainText(/62\.5\s*ק״ג/);
  await expect(shown).toContainText("1.5 ק״ג פחות");
  await expect(shown).toContainText("1.5 ס״מ פחות");
  await expect(shown, "three of the four whose day has come").toContainText("75%");
  await expect(shown).toContainText("ישנתי טוב השבוע");
  await reflow(page, "coach progress"); await auditState(page, "coach progress");

  // The report is there as soon as it is sent, here and on the card.
  await rpc(trainee.client, "report_pain_v1", { p_relationship_id: id, p_calendar_workout_id: null, p_notes: "כאב בכתף", p_operation_id: randomUUID() });
  await page.reload();
  await expect(shown).toContainText("כאב בכתף");
  await page.getByRole("link", { name: "לכרטיס המלא" }).click();
  await expect(page.getByRole("navigation", { name: "אזורי הפרופיל" }).getByRole("link", { name: "התקדמות" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "לאורך זמן" })).toBeVisible();
  await expect(page.locator(".cpv")).toContainText("75%");

  // Somebody without anything yet, and the trainee of another coach.
  await page.goto("/coach/progress");
  await picker.selectOption(other.rel);
  await expect(page).toHaveURL(new RegExp(`c=${other.rel}`));
  await expect(page.locator(".cpv")).toContainText("עוד אין מדידות");
  await page.goto(`/coach/progress?c=${stranger.relationshipId}`);
  await expect(picker).toHaveValue(id);
  await expect(picker.locator(`option[value="${stranger.relationshipId}"]`)).toHaveCount(0);
  await expect(page.locator(`main a[href*="${stranger.relationshipId}"]`)).toHaveCount(0);
});

test("a coach without trainees sees what will be here", async ({ page, baseURL }) => {
  const coach = await synthetic(randomUUID() + "@e2e.or.test", randomUUID(), true);
  await page.context().addCookies([{ name: "or_session", value: coach.token, url: baseURL! }]);
  await page.goto("/coach/progress");
  await expect(page.getByRole("heading", { name: "עוד אין מתאמנים" })).toBeVisible();
  for (const path of ["/coach", "/coach/clients", "/coach/clients?f=invited"]) expect((await page.goto(path))!.status(), path).toBe(200);
});
