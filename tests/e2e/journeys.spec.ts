import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "./test";
import { coachAndTrainee, login, rpc, sql, TZ, workoutToday, type Account } from "./fixtures";
import { begin, instrument } from "./ux";
import { addDaysIso } from "../../src/lib/dates";

// Core journeys end to end: real UI, real server, every outcome asserted in the database
// (end conditions from docs/frontend/evaluation/task-corpus.json).
const localIso = (offsetDays: number) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(Date.now() + offsetDays * 86400000));

test("U16 coach reads a new pain report on Today and answers it there", async ({ page }) => {
  await instrument(page);
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  const w = await workoutToday(coach, relationshipId);
  const note = `כאב בדיקה ${randomUUID().slice(0, 6)}`;
  await rpc(trainee.client, "report_pain_v1", { p_relationship_id: relationshipId, p_calendar_workout_id: w.calendarId, p_notes: note, p_operation_id: randomUUID() });
  await login(page, coach);
  const end = await begin(page);
  await page.getByRole("button", { name: /מענה לדיווח/ }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText(note)).toBeVisible();                             // the whole report, where it is answered
  const reply = `תודה, בואי נעדכן ${randomUUID().slice(0, 4)}`;
  await sheet.getByRole("textbox").fill(reply);
  await sheet.getByRole("button", { name: "שליחה בלבד" }).click();
  await expect(sheet).toHaveCount(0);
  await end("U16", "coach", { source: "journeys.spec", note: "end = report detail seen and answered from Today" });
  expect(sql(`select count(*) from notifications where relationship_id='${relationshipId}' and kind='pain_reported' and read_at is null`), "sending alone leaves the report open").toBe("1");
  await page.goto(`/coach/messages/${relationshipId}`);
  await expect(page.getByRole("list", { name: /שיחה עם/ }).getByText(reply)).toBeVisible();
  await expect(page.getByLabel(/הודעה ל/)).toHaveValue("");
  expect(sql(`select count(*) from chat_messages where relationship_id='${relationshipId}' and body='${reply}' and sender_id='${coach.id}'`)).toBe("1");
  // mark as read on the profile clears it from the queue
  await page.goto(`/coach/clients/${relationshipId}`);
  await page.getByRole("button", { name: "סימון כטופל בלי הודעה" }).click();
  await expect(page.getByRole("heading", { name: /דיווח כאב פתוח/ })).toHaveCount(0);
  expect(sql(`select count(*) from notifications where relationship_id='${relationshipId}' and recipient_id='${coach.id}' and kind='pain_reported' and read_at is null`)).toBe("0");
});

test("T29 coach schedules a workout for a trainee from the calendar", async ({ page }) => {
  await instrument(page);
  const { coach, relationshipId } = await coachAndTrainee();
  await workoutToday(coach, relationshipId);
  const before = Number(sql(`select count(*) from calendar_workouts where relationship_id='${relationshipId}'`));
  const day = localIso(2);
  await login(page, coach);
  const end = await begin(page);
  await page.goto(`/coach/calendar?w=${day}&rel=${relationshipId}`);
  await page.waitForLoadState("networkidle"); // sync only: filling before hydration lets React reset the date to its default (today 10:30 = past)
  await page.getByLabel("תאריך").first().fill(day);
  await page.getByLabel("שעה").first().fill("10:30");
  await page.getByRole("button", { name: "שיבוץ", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "שובץ" })).toBeVisible();
  expect(Number(sql(`select count(*) from calendar_workouts where relationship_id='${relationshipId}'`))).toBe(before + 1);
  expect(sql(`select to_char(scheduled_at at time zone '${TZ}', 'YYYY-MM-DD HH24:MI') from calendar_workouts where relationship_id='${relationshipId}' order by scheduled_at desc limit 1`)).toBe(`${day} 10:30`);
  await end("T29", "coach", { source: "journeys.spec" });
});

test("a weekly workout is booked once for all its weeks", async ({ page }) => {
  const { coach, relationshipId } = await coachAndTrainee();
  await workoutToday(coach, relationshipId);
  const day = localIso(2);
  await login(page, coach);
  await page.goto(`/coach/calendar?w=${day}&rel=${relationshipId}`);
  await page.waitForLoadState("networkidle");
  await page.getByLabel("תאריך").first().fill(day);
  await page.getByLabel("שעה").first().fill("10:30");
  await page.getByLabel("חזרה").selectOption("4");
  await page.getByRole("button", { name: "שיבוץ", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "שובצו 4 אימונים" })).toBeVisible();
  const booked = sql(`select string_agg(to_char(scheduled_at at time zone '${TZ}', 'YYYY-MM-DD HH24:MI'), ',' order by scheduled_at)
    from calendar_workouts where relationship_id='${relationshipId}' and to_char(scheduled_at at time zone '${TZ}', 'HH24:MI')='10:30'`).split(",");
  expect(booked).toEqual([0, 7, 14, 21].map((n) => `${addDaysIso(day, n)} 10:30`));
});

test("U10 trainee moves her planned workout to another day", async ({ page }) => {
  await instrument(page);
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  const w = await workoutToday(coach, relationshipId);
  const rev = Number(sql(`select revision from calendar_workouts where id='${w.calendarId}'`));
  const day = localIso(3);
  await login(page, trainee);
  const end = await begin(page);
  await page.goto("/app/calendar");
  await page.getByRole("button", { name: "הזזה או ביטול" }).first().click();
  await page.getByRole("dialog").getByLabel("תאריך").fill(day);
  await page.getByRole("dialog").getByLabel("שעה").fill("09:00");
  await page.getByRole("button", { name: "הזזה למועד החדש" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(sql(`select to_char(scheduled_at at time zone '${TZ}', 'YYYY-MM-DD HH24:MI')||'|'||revision from calendar_workouts where id='${w.calendarId}'`)).toBe(`${day} 09:00|${rev + 1}`);
  expect(sql(`select count(*) from calendar_workouts where relationship_id='${relationshipId}'`)).toBe("1"); // no duplicate
  await end("U10", "trainee", { source: "journeys.spec" });
});

test("U07 trainee submits a due check-in; a low score raises the coach alert", async ({ page }) => {
  await instrument(page);
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  // The worker only creates a form for an active membership covering today (engagement_entitlement migration).
  sql(`insert into public.memberships(relationship_id, tier, starts_on, ends_on, initial_months, status) values ('${relationshipId}', 'basic', current_date - 5, current_date + 85, 3, 'active')`);
  await rpc(coach.client, "configure_checkin_v1", { p_relationship_id: relationshipId, p_tier: null, p_cadence: "monthly", p_anchor_date: localIso(-1), p_local_time: "08:00", p_timezone: TZ, p_enabled: true, p_overdue_after_hours: 48 });
  sql(`update public.checkin_schedules set effective_at = now() - interval '8 days' where relationship_id='${relationshipId}'; select or_private.run_engagement_jobs(now());`);
  const id = sql(`select id from checkins where relationship_id='${relationshipId}' and status <> 'submitted' order by scheduled_at desc limit 1`);
  expect(id).not.toBe("");
  await login(page, trainee);
  const end = await begin(page);
  await page.getByRole("link", { name: "למילוי" }).click();
  await page.locator("#ck-w").fill("61.5");
  for (const g of ["אנרגיה", "שינה", "עומס באימונים", "התאוששות", "רעב", "שובע", "הרגלים"]) await page.getByRole("radiogroup", { name: g, exact: true }).getByRole("radio", { name: g === "שינה" ? "1" : "3", exact: true }).check();
  await page.getByLabel("מה עבד טוב?").fill("הגעתי לאימונים");
  await page.getByLabel("מה צריך שיפור?").fill("שינה קצרה");
  await page.getByRole("button", { name: "שליחת השאלון" }).click();
  await expect(page.getByRole("status").filter({ hasText: "השאלון נשלח" }).first()).toBeVisible();
  expect(sql(`select status||'|'||weight_kg||'|'||(scores->>'sleep') from checkins where id='${id}'`)).toBe("submitted|61.5|1");
  expect(sql(`select count(*) from notifications where relationship_id='${relationshipId}' and kind='checkin_low_score'`)).not.toBe("0");
  await end("U07", "trainee", { source: "journeys.spec" });
});

test("U08 trainee records a body measurement", async ({ page }) => {
  await instrument(page);
  const { trainee, relationshipId } = await coachAndTrainee();
  await login(page, trainee);
  const end = await begin(page);
  await page.goto("/app/progress");
  await page.getByLabel("משקל (ק״ג)").fill("63.2");
  await page.getByText("הוספת צעדים, אחוז שומן או תחושה").click();
  await page.getByLabel("צעדים", { exact: true }).fill("7400");
  await page.getByRole("button", { name: "שמירת המדידה" }).click();
  await expect(page.getByRole("status").filter({ hasText: "המדידה נשמרה" })).toBeVisible();
  expect(sql(`select weight_kg::float8||'|'||steps from progress_metrics where relationship_id='${relationshipId}' and measured_on='${localIso(0)}'`)).toBe("63.2|7400");
  await page.getByRole("link", { name: "תוצאות", exact: true }).click();
  await expect(page.getByRole("table")).toContainText("63.2");
  await end("U08", "trainee", { source: "journeys.spec" });
});

test("U12 trainee requests and withdraws membership cancellation", async ({ page }) => {
  await instrument(page);
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  // Synthetic active membership (operator setup): plan catalog belongs to the business owner, not this e2e coach.
  sql(`insert into memberships(id, relationship_id, tier, starts_on, ends_on, initial_months, status) values ('${randomUUID()}', '${relationshipId}', 'basic', current_date - 5, current_date + 85, 3, 'active')`);
  void coach;
  await login(page, trainee);
  const end = await begin(page);
  await page.goto("/app/account");
  await page.getByRole("button", { name: "בקשה לסיום המסגרת" }).click();
  await page.getByRole("button", { name: "שליחת הבקשה" }).click();
  await expect(page.getByRole("status").filter({ hasText: "נשלחה בקשה לסיום" })).toBeVisible();
  expect(sql(`select cancellation_requested_on is not null from memberships where relationship_id='${relationshipId}' and status='active'`)).toBe("t");
  await page.getByRole("button", { name: "ביטול בקשת הסיום" }).click();
  await page.getByRole("button", { name: "כן, להמשיך במסגרת" }).click();
  await expect(page.getByRole("button", { name: "בקשה לסיום המסגרת" })).toBeVisible();
  expect(sql(`select cancellation_requested_on is null from memberships where relationship_id='${relationshipId}' and status='active'`)).toBe("t");
  await end("U12", "trainee", { source: "journeys.spec" });
});

test("U21 trainee submits a privacy request", async ({ page }) => {
  await instrument(page);
  const { trainee } = await coachAndTrainee();
  await login(page, trainee);
  const end = await begin(page);
  await page.goto("/app/account");
  await page.getByRole("link", { name: /פרטיות והסכמות/ }).click();
  await page.getByLabel("סוג הבקשה").selectOption("export");
  await page.getByRole("button", { name: "שליחת בקשה" }).click();
  await page.getByRole("button", { name: "אישור ושליחה" }).click();
  await expect(page.getByRole("status").filter({ hasText: "הבקשה נשלחה" })).toBeVisible();
  expect(sql(`select kind from privacy_requests where requester_id='${trainee.id}'`)).toBe("export");
  await end("U21", "trainee", { source: "journeys.spec" });
});

test("U15 invited trainee completes onboarding: details, health declaration (no), terms", async ({ page }) => {
  await instrument(page);
  const { trainee, relationshipId } = await coachAndTrainee({ onboarded: false });
  await loginAny(page, trainee);
  const end = await begin(page);
  await page.goto("/onboarding");
  for(const [id,value] of Object.entries({birth_date:"1995-06-15",phone:"050-0000000",city:"חיפה",preferred_address:"את"})) {
    await page.locator("#ob-"+id).fill(value);
  }
  await page.locator("#ob-tier").selectOption("basic");
  await expect(page.locator("form textarea, form fieldset.hf-q")).toHaveCount(0); // background and preferences are covered by phone
  await page.getByRole("button", { name: "שמירה והמשך" }).click();
  const qs = page.locator("fieldset.hf-q");
  await expect(qs.first()).toBeVisible();
  for (let i = 0; i < await qs.count(); i++) await qs.nth(i).getByRole("radio", { name: "לא", exact: true }).check();
  await page.getByRole("button", { name: "חתימה על ההצהרה" }).click();
  await expect(page.getByRole("status").filter({ hasText: "יש הצהרת בריאות בתוקף" })).toBeVisible();
  await page.getByRole("button", { name: "המשך לתקנון" }).click();
  const agreement=page.locator('input[type="checkbox"][required]');
  await expect(agreement).toBeVisible();
  await agreement.check();
  await expect(agreement).toBeChecked();
  await page.getByRole("button", { name: "קראתי ומאשר/ת את התקנון" }).click();
  await expect(page.getByRole("status").filter({ hasText: "התקנון אושר" })).toBeVisible();
  await page.getByRole("button", { name: "סיום והתחלה" }).click();
  await page.waitForURL("**/app");
  expect(sql(`select (completed_at is not null)::text from onboarding where relationship_id='${relationshipId}'`)).toBe("true");
  expect(sql(`select count(*) from health_declarations where relationship_id='${relationshipId}' and not clearance_required`)).toBe("1");
  expect(sql(`select count(*) from consents where relationship_id='${relationshipId}'`)).not.toBe("0");
  await end("U15", "trainee", { source: "journeys.spec" });
});

async function loginAny(page: Page, a: Account) {
  await page.goto("/login");
  await page.getByLabel("אימייל").fill(a.email);
  await page.getByLabel("סיסמה").fill(a.password);
  await page.getByRole("button", { name: "כניסה" }).click();
  await page.waitForURL(/\/(app|coach|onboarding)(\/|$)/);
}
