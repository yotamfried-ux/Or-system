import type { Browser } from "@playwright/test";
import { auditState, reflow } from "../accessibility/check";
import { addDaysIso, localDate } from "../../src/lib/dates";
import { addExercises, saved, send, startFor, unfold } from "./coach-ui";
import { coachAndTrainee, ensureLocalDayHeadroom, login, sql, TZ, workoutToday, type Account } from "./fixtures";
import { member } from "./progress-fixtures";
import { expect, test, type Page } from "./test";

// What one side does, the other side sees. Every action is made on the screen, read from the database,
// and then looked for on the screen of the other person, where it also has to be readable and fit.
// BOTH_SHOTS=<folder> keeps a picture of every screen that received something.
const day = (n: number) => addDaysIso(localDate(new Date()), n);
const own = (coach: Account) => sql(`insert into or_private.owner_grants(profile_id) values('${coach.id}') on conflict do nothing`);
const skipTour = (rel: string) => sql(`insert into trainee_preferences(relationship_id,welcome_seen,tour_seen) values('${rel}',true,true) on conflict(relationship_id) do update set welcome_seen=true,tour_seen=true`);

async function second(browser: Browser, who: Account) {
  const { viewport, isMobile, hasTouch, userAgent, deviceScaleFactor, baseURL } = test.info().project.use;
  const page = await (await browser.newContext({ viewport, isMobile, hasTouch, userAgent, deviceScaleFactor, baseURL, locale: "he-IL", timezoneId: TZ })).newPage();
  await login(page, who);
  return page;
}
async function looks(page: Page, name: string) {
  await auditState(page, name); await reflow(page, name);
  if (process.env.BOTH_SHOTS) await page.screenshot({ path: `${process.env.BOTH_SHOTS}/${test.info().project.name}-${name.replaceAll(" ", "-")}.png`, fullPage: true });
}

test("a program that is built, sent and done: every number and word reaches the other side", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await ensureLocalDayHeadroom();
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee();
  member(rel, 20); skipTour(rel); own(coach);
  for (const name of ["לחיצת רגליים", "חתירה בכבל"]) sql(`insert into public.exercises(id,coach_id,name,category) values(gen_random_uuid(),'${coach.id}','${name}','רגליים')`);

  // The coach: sets, repetitions, a note and a fixed day.
  await login(page, coach);
  await startFor(page, rel, /מתוכנית חדשה/);
  await addExercises(page, ["לחיצת רגליים", "חתירה בכבל"]);
  const a = page.getByRole("region", { name: "אימון A", exact: true });
  await a.getByRole("textbox", { name: "סטים, לחיצת רגליים", exact: true }).fill("2");
  await a.getByRole("textbox", { name: "חזרות, לחיצת רגליים", exact: true }).fill("8");
  await a.getByRole("textbox", { name: "הערה, לחיצת רגליים" }).fill("לרדת לאט");
  await a.getByRole("textbox", { name: "סטים, חתירה בכבל", exact: true }).fill("1");
  const today = Number(sql("select extract(dow from or_private.today())"));
  await page.locator(".pp-day").first().getByRole("button", { name: new RegExp(`^יום ${["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"][today]}`) }).click();
  await saved(page);
  await send(page);
  const id = sql(`select id from calendar_workouts where relationship_id='${rel}' and fixed_day=or_private.today()`);
  expect(id).not.toBe("");

  // The trainee: sees it, does it, writes about it.
  const hers = await second(browser, trainee);
  await hers.goto("/app");
  await looks(hers, "trainee home with the program");
  await hers.goto(`/app/workout/${id}`);
  await hers.getByRole("button", { name: "התחלת אימון" }).click();
  const first = hers.locator(".wk-ex").first();
  await expect(first).toContainText("לחיצת רגליים"); await expect(first).toContainText("לרדת לאט");
  await looks(hers, "trainee workout as the coach wrote it");
  for (const [n, kg] of [[1, "42.5"], [2, "45"]] as const) {
    await first.getByLabel(`משקל בקילוגרם, סט ${n}`).fill(kg);
    await first.getByRole("button", { name: new RegExp(`בוצע\\?.*סט ${n}`) }).click();
  }
  await first.getByRole("button", { name: /הערה לאור/ }).click();
  await first.getByLabel(/הערה לאור על התרגיל/).fill("הסט השני היה כבד");
  await first.getByRole("button", { name: "שליחת ההערה" }).click();
  await expect(first.getByRole("list", { name: "הערות שנשלחו לאור" })).toContainText("הסט השני היה כבד");
  await hers.getByRole("button", { name: "דיווח על כאב או אי-נוחות" }).click();
  await hers.locator("#pain-notes").fill("כאב קל בברך");
  await hers.getByRole("button", { name: "שליחת הדיווח" }).click();
  await expect(hers.getByText("הדיווח התקבל אצל אור.")).toBeVisible();
  await hers.keyboard.press("Escape");
  await hers.getByRole("button", { name: "סיום אימון" }).click();
  await hers.getByRole("button", { name: "סיום חלקי ושמירה" }).click();
  await expect(hers.getByRole("status").filter({ hasText: "האימון נשמר כחלקי" })).toBeVisible();
  await hers.getByRole("button", { name: "משהו לא נרשם נכון?" }).click();
  await hers.locator("#fix-note").fill("בסט 1 הרמתי 40");
  await hers.getByRole("dialog").getByRole("button", { name: "שליחה לאור" }).click();
  await expect(hers.getByRole("dialog").getByText("התיקון נשלח לאור")).toBeVisible();
  expect(sql(`select string_agg(s.weight_kg::float8::text,' ' order by s.ordinal) from workout_sets s join workout_sessions w on w.id=s.session_id where w.calendar_workout_id='${id}' and s.completed`)).toBe("42.5 45");
  expect(sql(`select state from calendar_workouts where id='${id}'`)).toBe("partial");

  // The coach: the dashboard, the workout, the progress and the conversation.
  await page.goto("/coach?show=care");
  await expect(page.locator("main")).toContainText("כאב קל בברך"); await expect(page.locator("main")).toContainText("הסט השני היה כבד");
  await expect(page.locator(".dash"), "a workout that ended is not the next one").not.toContainText("הבא:");
  await looks(page, "coach home after a workout");
  await page.goto(`/coach/clients/${rel}?tab=training&workout=${id}`);
  const record = page.locator("#record");
  for (const text of ["42.5", "45", "הסט השני היה כבד", "כאב קל בברך"]) await expect(page.locator("main")).toContainText(text);
  await expect(record).toBeVisible();
  await looks(page, "coach reads the workout");
  await page.goto(`/coach/clients/${rel}?tab=tracking`);
  await expect(page.locator(".cpv-side")).toContainText("45 ק״ג"); await expect(page.locator(".cpv-said")).toContainText("כאב קל בברך");
  await expect(page.locator("main")).not.toContainText("עוד לא נרשם אימון ראשון"); await expect(page.locator(".cpv-top")).toContainText("0 מתוך 1");
  await looks(page, "coach progress after a workout");
  await page.goto(`/coach/messages/${rel}`);
  await expect(page.locator(".chat__msg p")).toContainText(["בסט 1 הרמתי 40"]);

  // The answer to the report goes back to her.
  await page.goto(`/coach/clients/${rel}`);
  await page.locator(".cp-pain").getByText("מענה לדיווח").click();
  await page.locator(".cp-pain").getByRole("textbox").fill("ננוח יומיים ונדבר");
  await page.locator(".cp-pain").getByRole("button", { name: /^שליחה/ }).first().click();
  await expect.poll(() => sql(`select count(*) from chat_messages where relationship_id='${rel}' and body='ננוח יומיים ונדבר'`)).toBe("1");
  await hers.goto("/app/messages");
  await expect(hers.getByRole("list", { name: /שיחה עם/ })).toContainText("ננוח יומיים ונדבר");
  await looks(hers, "trainee reads the answer");
  await hers.context().close();
});

test("measuring and a questionnaire: every value reaches the coach as it was typed", async ({ page, browser }) => {
  test.setTimeout(240_000);
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee();
  member(rel, 60); skipTour(rel); own(coach);
  sql(`insert into progress_metrics(relationship_id,measured_on,weight_kg,circumferences_cm) values('${rel}',or_private.today()-28,64,'{"waist":73}')`);

  // The coach sends the questionnaire by hand.
  const office = await second(browser, coach);
  await office.goto(`/coach/clients/${rel}?tab=tracking`);
  await office.locator("#followup").getByRole("button", { name: "לשלוח שאלון עכשיו" }).click();
  await expect(office.locator("#followup").getByRole("status")).toContainText("השאלון נשלח");

  await login(page, trainee);
  await page.goto("/app/progress?part=entry");
  const values = { weight: "62.5", steps: "8200", bodyFat: "24.5", chest: "91", waist: "71.5", abdomen: "78", hips: "97", thigh: "56", arm: "28.5" };
  for (const more of await page.locator("details.pg-more summary").all()) await more.click();
  for (const [key, value] of Object.entries(values)) await page.locator("#m-" + key).fill(value);
  await page.locator("#m-note").fill("הרגשתי חזקה השבוע");
  await page.getByRole("button", { name: "שמירת המדידה" }).click();
  await expect(page.getByRole("status").filter({ hasText: "המדידה נשמרה" })).toBeVisible();
  expect(sql(`select weight_kg::float8||' '||steps||' '||(circumferences_cm->>'waist') from progress_metrics where relationship_id='${rel}' and measured_on=or_private.today()`)).toBe("62.5 8200 71.5");

  await page.goto("/app");
  await looks(page, "trainee home with a questionnaire");
  await page.getByRole("link", { name: "למילוי" }).first().click();
  await page.waitForURL("**/app/checkin/*");
  await page.locator("#ck-w").fill("62.5");
  for (const g of await page.getByRole("radiogroup").all()) await g.getByRole("radio").nth(3).check();
  await page.getByLabel("מה עבד טוב?").fill("הגעתי לכל האימונים");
  await page.getByLabel("מה צריך שיפור?").fill("שינה קצרה");
  await page.getByRole("button", { name: "שליחת השאלון" }).click();
  await expect(page.getByRole("status").filter({ hasText: "השאלון נשלח" }).first()).toBeVisible();
  expect(sql(`select count(*) from checkins where relationship_id='${rel}' and status='submitted'`)).toBe("1");

  await office.goto("/coach/progress");
  await expect(office.locator("main")).toContainText(trainee.name); await expect(office.locator("main")).toContainText("62.5");
  await looks(office, "coach progress page after measuring");
  await office.goto(`/coach/clients/${rel}?tab=tracking`);
  for (const text of ["62.5", "71.5", "8200", "91", "78", "97", "56", "28.5", "הרגשתי חזקה השבוע", "הגעתי לכל האימונים", "שינה קצרה"]) await expect(office.locator("main")).toContainText(text);
  await looks(office, "coach card after measuring");
  await office.goto("/coach?show=care");
  await looks(office, "coach home after measuring");
  await office.context().close();
});

test("a booked workout, a change of it and what was agreed reach the trainee", async ({ page, browser }) => {
  test.setTimeout(240_000);
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee({ tier: "personal" });
  sql(`insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months,initial_sessions,remaining_sessions) select '${rel}','personal',or_private.today()-5,or_private.today()+85,3,24,20 where not exists(select from memberships where relationship_id='${rel}')`);
  skipTour(rel); own(coach);
  await login(page, coach);
  await page.goto(`/coach/calendar?new=1&d=${day(3)}&rel=${rel}`);
  const form = page.getByRole("form", { name: "אימון חדש" });
  await form.getByLabel("תאריך").fill(day(3));
  await form.getByLabel("שעה").selectOption("10:30");
  await form.getByRole("button", { name: "קביעת האימון" }).click();
  await expect(page.locator(".undo-bar")).toContainText("נקבע");
  expect(sql(`select to_char(scheduled_at at time zone '${TZ}','YYYY-MM-DD HH24:MI') from calendar_workouts where relationship_id='${rel}'`)).toBe(`${day(3)} 10:30`);

  const hers = await second(browser, trainee);
  await hers.goto("/app/program");
  await expect(hers.locator("main")).toContainText("10:30");
  await looks(hers, "trainee sees a booked workout");

  await page.goto(`/coach/messages/${rel}`);
  await page.locator("#chat-body").fill("נפגשים בחמישי, להביא מים");
  await page.getByRole("button", { name: "שליחה" }).click();
  await expect(page.locator(".chat__msg.is-mine")).toContainText("להביא מים");
  await hers.goto("/app");
  await expect(hers.locator(".nav-new:visible").first()).toBeVisible();
  await looks(hers, "trainee home with a message");
  await hers.goto("/app/messages");
  await expect(hers.locator(".chat__msg p")).toHaveText(["נפגשים בחמישי, להביא מים"]);

  // Her details and her requests come back to the coach.
  await hers.goto("/app/account");
  await hers.getByLabel("עיר").fill("כרמיאל");
  await hers.locator("form").filter({ has: hers.getByLabel("עיר") }).getByRole("button").last().click();
  await expect.poll(() => sql(`select city from onboarding where relationship_id='${rel}'`)).toBe("כרמיאל");
  await hers.getByRole("button", { name: "בקשה לסיום המסגרת" }).click();
  await hers.getByRole("button", { name: "שליחת הבקשה" }).click();
  await expect(hers.getByRole("status").filter({ hasText: "נשלחה בקשה לסיום" })).toBeVisible();
  await looks(hers, "trainee account with a request");
  await hers.goto("/app/account/privacy");
  await hers.getByLabel("סוג הבקשה").selectOption("export");
  await hers.getByRole("button", { name: "שליחת בקשה" }).click();
  await hers.getByRole("button", { name: "אישור ושליחה" }).click();
  await expect(hers.getByRole("status").filter({ hasText: "הבקשה נשלחה" })).toBeVisible();

  await page.goto(`/coach/clients/${rel}?tab=membership`);
  await unfold(page, "פרטי קשר");
  await expect(page.locator("#cc-c")).toHaveValue("כרמיאל");
  await expect(page.locator("section[aria-labelledby=ms-t]")).toContainText(/ביקש|בקשה|סיום/);
  await looks(page, "coach membership with a request");
  await page.goto("/coach?show=care");
  await expect(page.locator("main"), "a request to end the membership waits on the home page").toContainText("בקשה לסיים את המסגרת");
  await expect(page.getByRole("link", { name: /פרטיות/ }).first()).toBeVisible();
  await looks(page, "coach home with requests");
  // Withdrawn by the trainee, it no longer waits for the coach.
  await hers.goto("/app/account");
  await hers.getByRole("button", { name: "ביטול בקשת הסיום" }).click();
  await hers.getByRole("button", { name: "כן, להמשיך במסגרת" }).click();
  await expect(hers.getByRole("button", { name: "בקשה לסיום המסגרת" })).toBeVisible();
  await page.reload();
  await expect(page.locator("main")).not.toContainText("בקשה לסיים את המסגרת");
  await hers.context().close();
});

test("joining: the details and the health answers reach the coach", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee({ onboarded: false });
  own(coach);
  await page.goto("/login");
  await page.getByLabel("אימייל").fill(trainee.email); await page.getByLabel("סיסמה").fill(trainee.password);
  await page.getByRole("button", { name: "כניסה" }).click(); await page.waitForURL("**/onboarding");
  for (const [k, v] of Object.entries({ birth_date: "1995-06-15", phone: "050-0000000", city: "נתניה", preferred_address: "את" })) await page.locator("#ob-" + k).fill(v);
  await page.locator("#ob-tier").selectOption("basic");
  await page.getByRole("button", { name: "שמירה והמשך" }).click();
  const questions = page.locator("fieldset.hf-q");
  await expect(questions.first()).toBeVisible();
  for (let i = 0; i < await questions.count(); i++) await questions.nth(i).getByRole("radio", { name: "לא", exact: true }).check();
  await page.getByRole("button", { name: "חתימה על ההצהרה" }).click();
  await expect(page.getByText("יש הצהרת בריאות בתוקף.")).toBeVisible(); // going on waits for the signature to be saved (required-fields.spec.ts)
  await page.getByRole("button", { name: "המשך לתקנון" }).click();
  await page.locator('input[type="checkbox"][required]').check();
  await page.getByRole("button", { name: "קראתי ומאשר/ת את התקנון" }).click();
  await page.getByRole("button", { name: "סיום והתחלה" }).click();
  await page.waitForURL("**/app");
  const office = await second(browser, coach);
  await office.goto("/coach?show=care");
  await looks(office, "coach home after joining");
  await office.goto(`/coach/clients/${rel}?tab=membership`);
  await unfold(office, "פרטי קשר");
  await expect(office.locator("#cc-c")).toHaveValue("נתניה");
  await expect(office.locator("#cc-p")).toHaveValue(/50-?0000000/);
  await expect(office.locator("main")).toContainText("הצהרת בריאות");
  await looks(office, "coach reads the details of a new trainee");
  await office.context().close();
});

test("a workout that the coach cancels leaves the trainee's page", async ({ page, browser }) => {
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee();
  member(rel, 10); skipTour(rel);
  const { calendarId } = await workoutToday(coach, rel);
  const hers = await second(browser, trainee);
  await expect(hers.locator("main")).toContainText("אימון בדיקה A");
  await login(page, coach);
  await page.goto(`/coach/calendar?way=online&view=day&w=${day(0)}`);
  await page.locator("[data-entry]").first().click();
  await page.getByRole("dialog").getByRole("button", { name: "ביטול האימון" }).click();
  await expect.poll(() => sql(`select state from calendar_workouts where id='${calendarId}'`)).toBe("cancelled");
  for (const path of ["/app", "/app/program"]) {
    await hers.goto(path);
    await expect(hers.getByRole("button", { name: /התחלת אימון/ })).toHaveCount(0);
  }
  await looks(hers, "trainee after a cancelled workout");
  await hers.context().close();
});
