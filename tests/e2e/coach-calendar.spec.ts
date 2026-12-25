import { randomUUID } from "node:crypto";
import { expect, test } from "./test";
import { coachAndTrainee, login, rpc, sql, TZ, workoutToday } from "./fixtures";
import { addDaysIso, localDate } from "../../src/lib/dates";

const day = (days: number) => addDaysIso(localDate(new Date()), days);
const at = (days: number, time: string) => sql(`select to_char(timezone('${TZ}',(or_private.today()+${days})+time '${time}') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')`);

test("a plus pressed again returns to the form, and the group window opens on the pressed day", async ({ page }) => {
  const { coach, relationshipId } = await coachAndTrainee();
  await workoutToday(coach, relationshipId);
  await login(page, coach);
  await page.goto(`/coach/calendar?w=${day(14)}`);
  const plus = page.locator(".cal-day__add").last();
  await plus.click();
  await expect(page.locator("#new")).toBeInViewport();
  await plus.scrollIntoViewIfNeeded();
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await plus.click();
  await expect(page.locator("#sc-rel")).toBeFocused();
  await expect(page.locator("#new h2")).toBeInViewport();
  const chosen = await page.locator("#sc-date").inputValue();
  await page.getByRole("button", { name: "אימון קבוצתי" }).click();
  await expect(page.getByRole("dialog").getByLabel("תאריך")).toHaveValue(chosen);
});

test("a group stands among the other workouts of its day by the hour", async ({ page }) => {
  const { coach, relationshipId } = await coachAndTrainee();
  const s = await workoutToday(coach, relationshipId);
  await rpc(coach.client, "create_group_session_v1", { p_id: randomUUID(), p_label: "קבוצת בוקר", p_scheduled_at: at(7, "09:00"), p_time_zone: TZ });
  for (const time of ["07:30", "11:00"]) await rpc(coach.client, "schedule_workout_v1", { p_id: randomUUID(), p_assignment_id: s.assignmentId, p_workout_key: "A", p_scheduled_at: at(7, time), p_time_zone: TZ });
  await login(page, coach);
  await page.goto(`/coach/calendar?w=${day(7)}`);
  await expect(page.locator(".cal-item time")).toHaveText(["07:30", "09:00", "11:00"]);
});
