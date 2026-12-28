import { expect, test } from "./test";
import { coachAndTrainee, login, sql, workoutToday } from "./fixtures";
import { auditState, reflow } from "../accessibility/check";
import { openPicker, saved, send, startFor } from "./coach-ui";

test("fixed days are chosen in the program, fill the online calendar and reach the trainee", async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee();
  await workoutToday(coach, rel);
  await login(page, coach);
  await startFor(page, rel, /מהתוכנית הנוכחית/);
  const a = page.locator(".pp-day").first(), today = Number(sql("select extract(dow from or_private.today())"));
  const names = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"], day = (d: number) => a.getByRole("button", { name: new RegExp(`^יום ${names[d % 7]}.*אימון A$`) });
  await day(today + 1).click(); await day(today + 3).click(); await day(today + 4).click(); await day(today + 4).click();
  await expect(day(today + 1)).toHaveAttribute("aria-pressed", "true");
  await expect(day(today + 4)).toHaveAttribute("aria-pressed", "false");
  // A copy is for another day.
  await a.getByRole("button", { name: "שכפול אימון A" }).click();
  await expect(page.locator(".pp-day").nth(1).locator(".pp-days [aria-pressed=true]")).toHaveCount(0);
  await saved(page);
  await auditState(page, "days of a program"); await reflow(page, "days of a program");
  await page.reload();
  await expect(day(today + 3)).toHaveAttribute("aria-pressed", "true");
  await send(page);
  await expect(page.locator(".pp-fixed li")).toHaveCount(1);
  await auditState(page, "sent with days"); await reflow(page, "sent with days");
  const ahead = () => sql(`select concat_ws(' ',count(*),count(distinct extract(dow from fixed_day)),bool_or(has_time)::text,min(kind)) from calendar_workouts where relationship_id='${rel}' and fixed_day is not null and state='planned'`);
  expect(ahead()).toBe("24 2 false self");

  await page.getByRole("link", { name: "ליומן האונליין" }).click();
  await expect(page.getByRole("group", { name: "איזה יומן" }).getByRole("button", { name: "אונליין" })).toHaveAttribute("aria-pressed", "true");
  const month = sql("select to_char(or_private.today()+7,'YYYY-MM-DD')");
  await page.goto(`/coach/calendar?way=online&view=week&w=${month}`);
  await expect(page.locator("[data-entry]")).toHaveCount(2);
  await page.locator("[data-entry]").first().click();
  await expect(page.getByRole("dialog")).toContainText("בלי שעה");

  const hers = await (await browser.newContext()).newPage();
  await login(hers, trainee);
  await hers.goto("/app/program");
  await expect(hers.locator("main")).toContainText("אימון");

  // Taking a day off the program takes it off the calendar.
  await startFor(page, rel, /מהתוכנית הנוכחית/);
  await day(today + 3).click();
  await send(page);
  expect(ahead()).toBe("12 1 false self");
});

test("an exercise opens while it is chosen, and from the program itself", async ({ page }) => {
  const { coach, relationshipId: rel } = await coachAndTrainee();
  sql(`insert into public.exercises(id,coach_id,name,name_en,category,instructions,key_points) values(gen_random_uuid(),'${coach.id}','תרגיל עם הנחיות','Goblet Squat','רגליים','לעמוד יציב ולרדת לאט','גב ישר · ברכיים בקו'),(gen_random_uuid(),'${coach.id}','תרגיל אחר','','רגליים','','')`);
  await login(page, coach);
  await startFor(page, rel, /מתוכנית חדשה/);
  await openPicker(page);
  const dialog = page.getByRole("dialog");
  await dialog.locator("#pp-q").fill("תרגיל עם");
  const open = dialog.getByRole("button", { name: "פתיחת התרגיל תרגיל עם הנחיות" });
  await open.click();
  await expect(dialog).toContainText("לעמוד יציב ולרדת לאט");
  await expect(dialog.locator(".pp-show li")).toHaveCount(2);
  await expect(dialog.locator(".pp-show .ex-demo img")).toBeVisible();
  await expect(dialog.locator("#pp-q")).toBeHidden();
  await auditState(page, "exercise opened while choosing"); await reflow(page, "exercise opened while choosing");
  await dialog.getByRole("button", { name: "חזרה לרשימת התרגילים" }).click();
  await expect(open).toBeFocused();
  await expect(dialog.getByRole("checkbox", { name: "תרגיל עם הנחיות" })).not.toBeChecked();
  await open.click();
  await dialog.getByRole("button", { name: "סימון וחזרה לרשימה" }).click();
  await expect(dialog.getByRole("checkbox", { name: "תרגיל עם הנחיות" })).toBeChecked();
  await dialog.getByRole("button", { name: "הוספת תרגיל אחד" }).click();
  await page.locator(".pp-day").first().getByRole("button", { name: "פתיחת התרגיל תרגיל עם הנחיות" }).click();
  await expect(dialog).toContainText("לעמוד יציב ולרדת לאט");
  await dialog.getByRole("button", { name: "החלפה בתרגיל אחר" }).click();
  await dialog.locator("#pp-q").fill("תרגיל אחר");
  await dialog.getByRole("button", { name: "להחליף בתרגיל אחר" }).click();
  await expect(page.locator(".pp-day").first()).toContainText("תרגיל אחר");
});
