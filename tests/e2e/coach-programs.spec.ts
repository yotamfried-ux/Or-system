import { randomUUID } from "node:crypto";
import { addDaysIso, localDate } from "../../src/lib/dates";
import { expect, test, type Page } from "./test";
import { auditState, reflow } from "../accessibility/check";
import { coachAndTrainee, createAccount, ensureLocalDayHeadroom, laterTodayIso, login, onboard, rpc, sql, TZ, workoutToday, type Account } from "./fixtures";
import { addExercises, askSend, openPicker, saved, send, startFor, unfold } from "./coach-ui";

// Building a program for one trainee: from the list of people to the dates in her calendar.
const at = (days: number) => sql(`select to_char(timezone('${TZ}',(or_private.today()+${days})+time '10:00') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')`);
const library = (coach: Account, names: string[], area = "רגליים") => { for (const n of names) sql(`insert into public.exercises(id,coach_id,name,category) values(gen_random_uuid(),'${coach.id}','${n}','${area}')`); };
const active = (rel: string) => sql(`select id from program_assignments where relationship_id='${rel}' and ended_at is null`);
const workouts = (rel: string) => JSON.parse(sql(`select v.workouts from program_assignments a join program_versions v on v.program_id=a.program_id and v.version=a.program_version where a.relationship_id='${rel}' and a.ended_at is null`));
const draft = (rel: string) => JSON.parse(sql(`select workouts from or_private.program_drafts where relationship_id='${rel}'`) || "null");
const book = async (coach: Account, assignment: string, key: string, when: string) => { const id = randomUUID(); await rpc(coach.client, "schedule_workout_v1", { p_id: id, p_assignment_id: assignment, p_workout_key: key, p_scheduled_at: when, p_time_zone: TZ }); return id; };
/** On a phone one workout is shown at a time. */
const show = async (page: Page, letter: string) => { const b = page.getByRole("navigation", { name: "האימונים בתוכנית" }).getByRole("button", { name: `אימון ${letter},` }); if (await b.isVisible()) await b.click(); };
const card = (page: Page, letter: string) => page.getByRole("region", { name: `אימון ${letter}`, exact: true });
const addWorkout = (page: Page) => page.getByRole("button", { name: "הוספת אימון", exact: true }).filter({ visible: true }).click();
const undo = (page: Page) => page.locator(".undo-bar").getByRole("button", { name: "ביטול" }).click();
/** A second trainee of the same coach. */
async function another(coach: Account, name: string) {
  const t = await createAccount("second", name);
  const { token } = await rpc<{ token: string }>(coach.client, "create_invitation_v1", { p_email: t.email });
  const id = await rpc<string>(t.client, "accept_invitation_v1", { p_token: token });
  await onboard(t, id, "basic");
  return { t, id };
}

test("a first program: from the list of trainees, through the picker, to the dates and one notice", async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee();
  library(coach, ["סקוואט סינתטי", "לאנג׳ סינתטי", "פלאנק סינתטי", "גשר סינתטי"]);
  await login(page, coach);
  await page.goto("/coach/programs");
  await expect(page.getByText("בלי תוכנית", { exact: true })).toBeVisible();
  await auditState(page, "list of trainees to build for"); await reflow(page, "list of trainees to build for");
  await page.getByRole("link", { name: new RegExp(trainee.name) }).click();
  await expect(page.getByRole("radio", { name: /מהתוכנית הנוכחית/ })).toHaveCount(0); // she has none
  // A copy without a source leads to the choice, and does not stay silent.
  await page.getByRole("radio", { name: /מהעתקה/ }).check();
  await page.getByRole("button", { name: "המשך לתרגילים" }).click();
  await expect(page.locator("[data-gap-note]")).toBeVisible();
  await auditState(page, "where a program starts from"); await reflow(page, "where a program starts from");
  await page.getByRole("radio", { name: /מתוכנית חדשה/ }).check();
  await page.getByRole("radio", { name: "עליון ותחתון" }).check();
  await page.getByRole("button", { name: "אימון אחד פחות" }).click();
  await expect(page.getByRole("list", { name: "האימונים שייווצרו" }).getByRole("listitem")).toHaveCount(3);
  await page.getByRole("button", { name: "אימון אחד פחות" }).click();
  await page.getByRole("button", { name: "המשך לתרגילים" }).click();

  await addExercises(page, ["סקוואט סינתטי"], "הוספת תרגיל אחד");
  const a = card(page, "A");
  await a.getByRole("textbox", { name: "סטים, סקוואט סינתטי", exact: true }).fill("4");
  await a.getByRole("textbox", { name: "חזרות, סקוואט סינתטי", exact: true }).fill("6");
  // Effort is written on the exercise itself, also with the comma of a Hebrew keyboard.
  const effort = a.getByRole("textbox", { name: /^RPE,.*סקוואט סינתטי$/ });
  await expect(effort).toHaveAttribute("inputmode", "decimal");
  await effort.pressSequentially("8,5");
  // What is rare sits behind one menu.
  await a.getByRole("button", { name: "עוד אפשרויות, סקוואט סינתטי" }).click();
  await auditState(page, "menu of an exercise"); await reflow(page, "menu of an exercise");
  await page.getByRole("button", { name: "שניות, טווח, מאמץ וסטים שונים", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "טווח חזרות" }).check();
  await expect(dialog.getByLabel(/RPE/)).toHaveValue("8,5");
  await auditState(page, "details of an exercise"); await reflow(page, "details of an exercise");
  await dialog.getByRole("button", { name: "סיום" }).click();
  await expect(a.getByRole("textbox", { name: "חזרות, עד, סקוואט סינתטי", exact: true })).toHaveValue("8");
  await a.getByRole("textbox", { name: "חזרות, עד, סקוואט סינתטי", exact: true }).fill("10");
  await expect(effort).toHaveValue("8,5");
  await expect(a.locator(".pp-note")).toHaveCount(0); // it is not said a second time
  // The note is written beside the numbers, without a menu.
  await a.getByRole("textbox", { name: "הערה, סקוואט סינתטי" }).fill("לרדת לאט");

  await show(page, "B");
  if (test.info().project.name === "desktop") await card(page, "B").getByRole("button", { name: /הוספת תרגילים/ }).click(); else await openPicker(page);
  await auditState(page, "exercise picker"); await reflow(page, "exercise picker");
  for (const name of ["פלאנק סינתטי", "גשר סינתטי", "לאנג׳ סינתטי"]) { await dialog.locator("#pp-q").fill(name); await dialog.getByRole("checkbox", { name: new RegExp(name) }).check(); }
  await dialog.getByRole("button", { name: "כשלושה ברצף" }).click();
  const b = card(page, "B");
  await expect(b).toContainText("שלושה ברצף");
  await b.getByRole("button", { name: "עוד אפשרויות, פלאנק סינתטי" }).click();
  await page.getByRole("button", { name: /^שניות, טווח/ }).click();
  await dialog.getByRole("radio", { name: "שניות", exact: true }).check();
  await dialog.getByRole("button", { name: "סיום" }).click();
  await b.getByRole("textbox", { name: "שניות, פלאנק סינתטי", exact: true }).fill("45");
  await saved(page);
  await reflow(page, "builder"); await auditState(page, "builder");

  await askSend(page);
  await dialog.getByLabel(/שם התוכנית/).fill("");
  await dialog.getByRole("button", { name: /^שליחה ל/ }).click();
  await expect(dialog.getByLabel(/שם התוכנית/)).toBeFocused();
  await dialog.getByLabel(/שם התוכנית/).fill("תוכנית ראשונה");
  await dialog.getByText("לשמור גם לשימוש חוזר").click();
  await auditState(page, "sending a program"); await reflow(page, "sending a program");
  await dialog.getByRole("button", { name: /^שליחה ל/ }).click();
  await expect(page.getByRole("heading", { name: /מוכנה$/ })).toBeVisible();
  await auditState(page, "program sent"); await reflow(page, "program sent");
  const [wa, wb] = workouts(rel);
  expect(wa.groups[0].exercises[0].sets).toEqual(Array(4).fill({ reps: 6, reps_max: 10, rest_seconds: 90, rpe: 8.5, notes: "לרדת לאט" }));
  expect(wb.groups[0].type).toBe("triset");
  expect(wb.groups[0].exercises[0].sets[0]).toEqual({ seconds: 45, rest_seconds: 90 });
  expect(wa.id).not.toBe(wb.id);
  expect(draft(rel)).toBeNull();

  // Nothing is said to her until there is a date. Then it is said once.
  const hers = await (await browser.newContext()).newPage();
  sql(`insert into trainee_preferences(relationship_id,welcome_seen,tour_seen) values('${rel}',true,true) on conflict(relationship_id) do update set welcome_seen=true,tour_seen=true`);
  sql(`insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months) select '${rel}','basic',or_private.today()-1,or_private.today()+80,3 where not exists(select 1 from memberships where relationship_id='${rel}' and status='active')`);
  await login(hers, trainee);
  await hers.goto("/app");
  const notice = hers.getByRole("region", { name: "תוכנית אימון חדשה" });
  await expect(hers.locator("#next-t")).toBeVisible();
  await expect(notice).toHaveCount(0);
  await page.getByRole("link", { name: "שיבוץ אימון פרונטלי" }).click();
  // The calendar opens with her chosen, and what is booked there has its kind and length.
  const panel = page.getByRole("form", { name: "אימון חדש" });
  await expect(panel).toContainText(trainee.name);
  await expect(panel.getByLabel("תאריך")).not.toHaveValue("");
  await panel.getByLabel("תאריך").fill(addDaysIso(localDate(new Date()), 8));
  await panel.getByLabel("שעה").selectOption("18:00");
  await panel.getByRole("button", { name: "קביעת האימון" }).click();
  await expect(panel).toHaveCount(0);
  const first = `from calendar_workouts where assignment_id='${active(rel)}'`;
  expect(sql(`select concat_ws(' ',kind,duration_minutes,has_time::text) ${first}`)).toBe("coach 60 true");
  await book(coach, active(rel), "A", at(2)); await book(coach, active(rel), "B", at(4));
  await hers.reload();
  await expect(notice).toHaveCount(1);
  await auditState(hers, "a new program is ready"); await reflow(hers, "a new program is ready");
  await notice.getByRole("button", { name: "הבנתי" }).click();
  await expect(notice).toHaveCount(0);
  await book(coach, active(rel), "A", at(6));
  await hers.reload();
  await expect(hers.locator("#next-t")).toBeVisible();
  await expect(notice).toHaveCount(0);
  await hers.close();
});

test("effort on the exercise itself: for all sets, different in each, wrong, and none at all", async ({ page, browser }) => {
  test.setTimeout(150_000);
  await ensureLocalDayHeadroom();
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee();
  library(coach, ["סקוואט סינתטי", "לאנג׳ סינתטי", "גשר סינתטי"]);
  await login(page, coach);
  await startFor(page, rel, /מתוכנית חדשה/);
  await addExercises(page, ["סקוואט סינתטי", "לאנג׳ סינתטי", "גשר סינתטי"]);
  const a = card(page, "A"), dialog = page.getByRole("dialog"), count = await a.getByRole("textbox", { name: "סטים, סקוואט סינתטי", exact: true }).inputValue().then(Number);
  const effort = (name: string) => a.getByRole("textbox", { name: new RegExp(`^RPE,.*${name}$`) });
  // One number is for all the sets, and is still there when the draft is opened again.
  await effort("סקוואט סינתטי").fill("8.5");
  await expect.poll(() => draft(rel)?.[0].groups[0]?.exercises[0].sets.map((s: { rpe?: string }) => String(s.rpe))).toEqual(Array(count).fill("8.5"));
  await saved(page);
  await page.reload();
  await expect(effort("סקוואט סינתטי")).toHaveValue("8.5");
  // A wrong number is marked where it stands, and sending leads back to it.
  await effort("לאנג׳ סינתטי").fill("11");
  await expect(effort("לאנג׳ סינתטי")).toHaveAttribute("aria-invalid", "true");
  await auditState(page, "a wrong effort"); await reflow(page, "a wrong effort");
  await askSend(page);
  await expect(effort("לאנג׳ סינתטי")).toBeFocused();
  await expect(page.locator("[data-gap-note]")).toHaveAttribute("data-gap-note", "RPE בין 1 ל-10");
  await expect(dialog).toHaveCount(0);
  await effort("לאנג׳ סינתטי").fill("7");
  await expect(effort("לאנג׳ סינתטי")).not.toHaveAttribute("aria-invalid", "true");
  // Sets that differ: the field gives way to a button that says so and opens them. Only the effort differs here.
  await a.getByRole("button", { name: "עוד אפשרויות, לאנג׳ סינתטי" }).click();
  await page.getByRole("button", { name: /^שניות, טווח/ }).click();
  await dialog.getByText("סטים שונים", { exact: true }).click();
  await dialog.getByLabel("RPE, סט 1", { exact: true }).fill("");
  await dialog.getByRole("button", { name: "סיום" }).click();
  const each = a.getByRole("button", { name: /^RPE שונה, בכל סט, לאנג׳ סינתטי: אין, 7/ });
  await expect(each).toContainText("שונה");
  await expect(effort("לאנג׳ סינתטי")).toHaveCount(0);
  await each.click();
  await dialog.getByLabel("RPE, סט 1", { exact: true }).fill("6.5");
  await dialog.getByLabel("RPE, סט 2", { exact: true }).fill("12");
  await dialog.getByRole("button", { name: "סיום" }).click();
  // A wrong number in one of them opens that set.
  await askSend(page);
  await expect(dialog.getByLabel("RPE, סט 2", { exact: true })).toBeFocused();
  await dialog.getByLabel("RPE, סט 2", { exact: true }).fill("9.5");
  await dialog.getByRole("button", { name: "סיום" }).click();
  await expect(a.getByRole("button", { name: /^RPE 6\.5–9\.5, בכל סט, לאנג׳ סינתטי: 6\.5, 9\.5/ })).toContainText("6.5–9.5");
  // Judged from the top. Halfway down, what is just passing under the fixed header counts as covered.
  await page.evaluate(() => scrollTo(0, 0));
  await auditState(page, "effort in the row"); await reflow(page, "effort in the row");
  // Every value is whole and can be pressed on the narrowest phone, also beside a range.
  await a.getByRole("button", { name: "עוד אפשרויות, סקוואט סינתטי" }).click();
  await page.getByRole("button", { name: /^שניות, טווח/ }).click();
  await dialog.getByRole("radio", { name: "טווח חזרות" }).check();
  await dialog.getByRole("button", { name: "סיום" }).click();
  await a.getByRole("textbox", { name: "חזרות, מ־, סקוואט סינתטי", exact: true }).fill("10");
  await a.getByRole("textbox", { name: "חזרות, עד, סקוואט סינתטי", exact: true }).fill("12");
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await a.locator(".pp-nums input, .pp-nums button").evaluateAll((all) => all.map((x) => { const at = (x.closest(".pp-range") ? x : x.closest("label") ?? x).getBoundingClientRect(), text = x.querySelector("b") ?? x;
    return { name: x.getAttribute("aria-label"), narrow: at.width < 44, cut: text.scrollWidth > text.clientWidth + 1 }; }).filter((x) => x.narrow || x.cut))).toEqual([]);
  await page.setViewportSize(size);

  await send(page);
  const [w] = workouts(rel), rpe = (i: number) => w.groups[i].exercises[0].sets.map((s: { rpe?: number }) => s.rpe);
  expect(rpe(0)).toEqual(Array(count).fill(8.5));
  expect(rpe(1)).toEqual([6.5, 9.5, ...Array(count - 2).fill(7)]);
  expect(w.groups[2].exercises[0].sets.every((s: object) => !("rpe" in s))).toBe(true); // it was left empty, and was sent
  const date = await book(coach, active(rel), "A", laterTodayIso(30));
  const hers = await (await browser.newContext()).newPage();
  await login(hers, trainee);
  await hers.goto(`/app/workout/${date}`);
  await hers.getByRole("button", { name: "התחלת אימון" }).click();
  await expect(hers.getByText(/RPE 8\.5/).first()).toBeVisible();
  await hers.close();
});

test("what is written in the row stays as it was written: a range, a word, and a long name", async ({ page }) => {
  test.setTimeout(150_000);
  const { coach, relationshipId: rel } = await coachAndTrainee();
  library(coach, ["סקוואט סינתטי", "גשר סינתטי"]);
  await login(page, coach);
  await startFor(page, rel, /מתוכנית חדשה/);
  await addExercises(page, ["סקוואט סינתטי", "גשר סינתטי"]);
  const a = card(page, "A"), dialog = page.getByRole("dialog");
  const box = (name: string, exercise = "סקוואט סינתטי") => a.getByRole("textbox", { name: `${name}, ${exercise}`, exact: true });
  const sets = (i: number) => draft(rel)?.[0].groups[i]?.exercises[0].sets as { reps?: string; reps_max?: string; rpe?: string }[] | undefined;
  // A range is typed as it is said, in the first field: the line leads on to the second one.
  const low = box("חזרות");
  await low.click();
  await low.pressSequentially("8");
  await page.keyboard.type("-12");
  await expect(box("חזרות, מ־")).toHaveValue("8");
  await expect(box("חזרות, עד")).toHaveValue("12");
  await expect.poll(() => sets(0)?.map((x) => `${x.reps}-${x.reps_max}`)).toEqual(Array(3).fill("8-12"));
  // Pasted whole it is the same, and an emptied second field makes it one number again.
  await box("חזרות", "גשר סינתטי").fill("10–15");
  await expect(box("חזרות, עד", "גשר סינתטי")).toHaveValue("15");
  await box("חזרות, עד", "גשר סינתטי").fill("");
  await expect(box("חזרות", "גשר סינתטי")).toHaveValue("10");
  await expect(a.locator(".pp-error")).toHaveCount(0);

  // A word is not thrown away: it is marked, and why is written whole under the fields.
  const effort = a.getByRole("textbox", { name: /^RPE,.*גשר סינתטי$/ }), row = a.locator(".pp-ex").filter({ hasText: "גשר סינתטי" }), why = row.locator(".pp-error");
  for (const [field, text, says] of [[effort, "קשה", "RPE בין 1 ל-10"], [box("מנוחה בשניות", "גשר סינתטי"), "דקה", "מנוחה: 0 עד 3600 שניות"], [box("חזרות", "גשר סינתטי"), "הרבה", "חזרות: מספר שלם בין 1 ל-1000"]] as const) {
    const before = await field.inputValue();
    await field.fill(text);
    await expect(field).toHaveValue(text);
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(field).toHaveAccessibleDescription(says);
    await askSend(page);
    await expect(field).toBeFocused();
    await expect(dialog).toHaveCount(0);
    await expect(why).toHaveText(says);
    for (const width of [320, 390, 1280]) {
      const size = page.viewportSize()!;
      await page.setViewportSize({ width, height: 800 });
      expect(await why.evaluate((x) => { const w = x.getBoundingClientRect(), r = x.closest(".pp-ex")!.getBoundingClientRect(), n = x.previousElementSibling!.getBoundingClientRect();
        return { inside: w.left >= r.left && w.right <= r.right && x.scrollWidth <= x.clientWidth, under: w.top >= n.bottom }; }), `${says} at ${width}`).toEqual({ inside: true, under: true });
      await page.setViewportSize(size);
    }
    await field.fill(before);
    await expect(why).toHaveCount(0);
  }
  // Neither do three or four sets become thirty-four.
  await box("סטים").fill("3-4");
  await expect(box("סטים")).toHaveAttribute("aria-invalid", "true");
  await box("סטים").blur();
  await expect(box("סטים")).toHaveValue("3");

  // The same in one set of several.
  await a.getByRole("button", { name: "עוד אפשרויות, גשר סינתטי" }).click();
  await page.getByRole("button", { name: /^שניות, טווח/ }).click();
  await dialog.getByText("סטים שונים", { exact: true }).click();
  await dialog.getByLabel("חזרות, סט 2", { exact: true }).click();
  await page.keyboard.press("End");
  await page.keyboard.type("-14");
  await expect(dialog.getByLabel("חזרות, מ־, סט 2", { exact: true })).toHaveValue("10");
  await expect(dialog.getByLabel("חזרות, עד, סט 2", { exact: true })).toHaveValue("14");
  await dialog.getByRole("button", { name: "סיום" }).click();

  // A long name is read whole on the narrowest phone, and stays one line of text.
  const name = a.getByRole("textbox", { name: /אימון A/ });
  await name.fill("אימון כוח לפלג הגוף התחתון עם דגש על ירך אחורית וישבן");
  await name.press("Enter");
  await expect(name).toHaveValue("אימון כוח לפלג הגוף התחתון עם דגש על ירך אחורית וישבן");
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await name.evaluate((x) => x.scrollHeight <= x.clientHeight + 1 && x.scrollWidth <= x.clientWidth)).toBe(true);
  await reflow(page, "a long name");
  await page.setViewportSize(size);
  await saved(page);
  await page.evaluate(() => scrollTo(0, 0));
  await auditState(page, "a range and a long name");
  await send(page);
  const [w] = workouts(rel);
  expect(w.groups[0].exercises[0].sets.map((x: { reps: number; reps_max?: number }) => [x.reps, x.reps_max])).toEqual(Array(3).fill([8, 12]));
  expect(w.groups[1].exercises[0].sets.map((x: { reps: number; reps_max?: number }) => [x.reps, x.reps_max])).toEqual([[10, 12], [10, 14], [10, 12]]);
});

test("a new program takes the place of an old one: dates move, what was done stays, and others keep theirs", async ({ page }) => {
  test.setTimeout(150_000);
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee();
  const s = await workoutToday(coach, rel), other = await another(coach, "מתאמנת שנייה");
  // Two workouts, as programs were stored before workouts had an identity.
  const w = (key: string) => ({ key, name: `אימון ישן ${key}`, classification: "full_body", groups: [{ type: "regular", exercises: [{ exercise_id: s.exercises[0], sets: [{ reps: 8, rest_seconds: 90 }] }] }] });
  await rpc(coach.client, "publish_program_v1", { p_id: s.programId, p_name: "תוכנית בדיקה", p_expected_version: 1, p_workouts: [w("A"), w("B")] });
  sql(`update program_assignments set ended_at=now() where id='${s.assignmentId}'`);
  await rpc(coach.client, "assign_program_v1", { p_id: randomUUID(), p_program_id: s.programId, p_program_version: 2, p_relationship_id: rel });
  await rpc(coach.client, "assign_program_v1", { p_id: randomUUID(), p_program_id: s.programId, p_program_version: 2, p_relationship_id: other.id });
  const old = active(rel), theirs = active(other.id);
  const a = await book(coach, old, "A", at(3)), b = await book(coach, old, "B", at(4)), bOther = await book(coach, theirs, "B", at(4));
  sql(`update calendar_workouts set kind='self',scheduled_at=timezone('${TZ}',(or_private.today()+4)+time '23:59') where id='${b}'`); // a date without an hour
  const running = await book(coach, old, "A", laterTodayIso(50));
  await rpc(trainee.client, "open_workout_v1", { p_calendar_workout_id: running }); // running while the program is replaced
  sql(`update public.exercises set archived_at=now() where id='${s.exercises[0]}'`); // and its exercise is in the archive

  await login(page, coach);
  await page.goto(`/coach/clients/${rel}?tab=training`);
  await page.getByRole("link", { name: "עריכת התוכנית" }).filter({ visible: true }).first().click();
  await page.getByRole("button", { name: "המשך לתרגילים" }).click();
  await expect(card(page, "A")).toContainText("התרגיל בארכיון");
  // B goes, a new workout takes its letter, and the new one is not the old one.
  await show(page, "B");
  await page.getByRole("button", { name: "מחיקת אימון B" }).click();
  await expect(page.locator(".pp-day")).toHaveCount(1);
  await page.getByRole("button", { name: "שכפול אימון A" }).click();
  await card(page, "B").getByRole("textbox", { name: "אימון B" }).fill("אימון אחר");
  await askSend(page);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("אימון אחד שנקבע בלוח יעבור");
  await expect(dialog.locator(".as-dates li")).toHaveCount(1);
  await expect(dialog.locator(".as-dates")).toContainText("אימון ישן B");
  await expect(dialog.locator(".as-dates")).toContainText("בלי שעה");
  await dialog.getByRole("button", { name: /^שליחה ל/ }).click();
  await expect(page.locator(".pp-done")).toContainText("אימון אחד לא קיים בתוכנית החדשה");
  await expect(page.locator(".pp-done .as-dates")).toContainText("אימון ישן B");
  await expect(page.locator(".pp-done .as-dates")).toContainText("בלי שעה");
  await auditState(page, "program sent with a date left"); await reflow(page, "program sent with a date left");

  const now = active(rel);
  const where = (id: string) => sql(`select assignment_id||' '||state from calendar_workouts where id='${id}'`);
  expect(now).not.toBe(old);
  expect(where(a)).toBe(`${now} planned`);
  expect(where(b)).toBe(`${old} planned`);
  expect(where(running)).toBe(`${old} in_progress`);
  // The other trainee has exactly what she had, and so does the program itself.
  expect(active(other.id)).toBe(theirs);
  expect(where(bOther)).toBe(`${theirs} planned`);
  expect(sql(`select latest_version from programs where id='${s.programId}'`)).toBe("2");
  await rpc(trainee.client, "open_workout_v1", { p_calendar_workout_id: running }); // she can go on
});

test("a place in a group workout is kept when the program is replaced, and she trains by the new one", async ({ page }) => {
  test.setTimeout(90_000);
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee({ tier: "group" });
  sql(`insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months) select '${rel}','group',or_private.today()-1,or_private.today()+80,3 where not exists(select 1 from memberships where relationship_id='${rel}' and status='active' and tier='group')`);
  const s = await workoutToday(coach, rel), group = randomUUID();
  await rpc(coach.client, "create_group_session_v1", { p_id: group, p_label: "קבוצת ערב", p_scheduled_at: laterTodayIso(55), p_time_zone: TZ });
  await rpc(coach.client, "enroll_group_session_v1", { p_group_session_id: group, p_assignment_id: s.assignmentId, p_workout_key: "A", p_request_id: randomUUID() });
  const place = () => sql(`select calendar_workout_id from group_session_participants where group_session_id='${group}' and removed_at is null`), before = place();
  await login(page, coach);
  await startFor(page, rel, /מהתוכנית הנוכחית/);
  await card(page, "A").getByRole("textbox", { name: "חזרות, סקוואט בדיקה", exact: true }).fill("5");
  await send(page);
  expect(place()).toBe(before);
  expect(sql(`select assignment_id||state from calendar_workouts where id='${before}'`)).toBe(`${active(rel)}planned`);
  const { id } = await rpc<{ id: string }>(trainee.client, "open_workout_v1", { p_calendar_workout_id: before });
  expect(sql(`select min(prescribed_reps) from workout_sets where session_id='${id}'`)).toBe("5");
});

test("two devices on one draft: nothing is written over, and the coach chooses", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const { coach, relationshipId: rel } = await coachAndTrainee();
  library(coach, ["סקוואט סינתטי"]);
  await login(page, coach);
  await startFor(page, rel, /מתוכנית חדשה/);
  const second = await (await browser.newContext()).newPage();
  await login(second, coach);
  await second.goto(`/coach/programs/for/${rel}`);
  const name = (p: Page) => card(p, "A").getByRole("textbox", { name: "אימון A" });
  await name(page).fill("מהמחשב"); await saved(page);
  await expect.poll(() => draft(rel)[0].name).toBe("מהמחשב");
  await name(second).fill("מהטלפון");
  await expect(second.getByText("נערכה בינתיים במקום אחר")).toBeVisible();
  expect(draft(rel)[0].name).toBe("מהמחשב");
  await auditState(second, "a draft changed elsewhere"); await reflow(second, "a draft changed elsewhere");
  // A refresh does not lose the choice.
  await second.reload();
  await expect(second.getByText("נערכה בינתיים במקום אחר")).toBeVisible();
  await expect(name(second)).toHaveValue("מהטלפון");
  await second.getByRole("button", { name: "להציג את הגרסה האחרת" }).click();
  await expect(name(second)).toHaveValue("מהמחשב");
  await name(second).fill("שוב מהטלפון");
  await expect.poll(() => draft(rel)[0].name).toBe("שוב מהטלפון");
  await name(page).fill("ההחלטה שלי");
  await page.getByRole("button", { name: "להמשיך עם מה שכאן" }).click();
  await expect.poll(() => draft(rel)[0].name).toBe("ההחלטה שלי");
  await saved(page);
  // Sent from one device, the other says so and offers a way on.
  await addExercises(page, ["סקוואט סינתטי"]);
  await send(page);
  await name(second).fill("מאוחר מדי");
  await expect(second.getByText("כבר נשלחה או נמחקה")).toBeVisible();
  await second.getByRole("button", { name: "לוותר על מה שכאן" }).click();
  await expect(second.getByRole("radio", { name: /מהתוכנית הנוכחית/ })).toBeVisible();
  await second.close();
});

test("a draft survives a lost connection and a refresh, and a sending that failed can be repeated", async ({ page, context }) => {
  test.setTimeout(120_000);
  const { coach, relationshipId: rel } = await coachAndTrainee();
  library(coach, ["לחיצת חזה סינתטית"]);
  await login(page, coach);
  await startFor(page, rel, /מתוכנית חדשה/);
  await addExercises(page, ["לחיצת חזה סינתטית"]);
  // The line still speaks of the save before this change for a moment, so the exercise itself is awaited.
  await expect.poll(() => draft(rel)[0].groups[0]?.exercises.length).toBe(1);
  await saved(page);
  await context.setOffline(true);
  const reps = page.getByRole("textbox", { name: "חזרות, לחיצת חזה סינתטית", exact: true });
  await reps.fill("7");
  await expect(page.locator(".pp-head .status-line")).toContainText("אין חיבור");
  // The browser closes before the connection is back.
  await context.setOffline(false);
  await page.evaluate(() => { const own = window.fetch; window.fetch = (...a) => (a[1]?.method === "POST" ? Promise.reject(new TypeError("offline")) : own(...a)); });
  await page.reload();
  await expect(reps).toHaveValue("7");
  await expect.poll(() => draft(rel)[0].groups[0].exercises[0].sets[0].reps).toBe("7");
  await saved(page);
  await askSend(page);
  await expect(page.getByRole("dialog")).not.toContainText("בודקים מה משתנה");
  await context.setOffline(true);
  await page.getByRole("dialog").getByRole("button", { name: /^שליחה ל/ }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
  expect(active(rel)).toBe("");
  await context.setOffline(false);
  await page.getByRole("dialog").getByRole("button", { name: /^שליחה ל/ }).click();
  await expect(page.getByRole("heading", { name: /מוכנה$/ })).toBeVisible();
  expect(workouts(rel)[0].groups[0].exercises[0].sets[0].reps).toBe(7);
});

test("a refresh while a save is on its way shows what was saved, not the draft before it", async ({ page }) => {
  test.setTimeout(90_000);
  const { coach, relationshipId: rel } = await coachAndTrainee();
  library(coach, ["לחיצת חזה סינתטית"]);
  await login(page, coach);
  await startFor(page, rel, /מתוכנית חדשה/);
  await addExercises(page, ["לחיצת חזה סינתטית"]);
  await expect.poll(() => draft(rel)[0].groups[0]?.exercises.length).toBe(1);
  await saved(page);
  const reps = page.getByRole("textbox", { name: "חזרות, לחיצת חזה סינתטית", exact: true }), before = await reps.inputValue();
  // The new page is read before the save and shown after it.
  const other = await page.context().newPage(), old = await (await other.goto(page.url()))!.text();
  await other.close();
  await reps.fill("7");
  await expect.poll(() => draft(rel)[0].groups[0].exercises[0].sets[0].reps).toBe("7");
  await saved(page);
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("or:program:for:")).length)).toBe(0);
  await page.route("**/coach/programs/for/**", (route) => route.request().resourceType() === "document"
    ? route.fulfill({ body: old, contentType: "text/html; charset=utf-8" }) : route.continue());
  await page.reload();
  expect(before).not.toBe("7");
  await expect(reps).toHaveValue("7");
  // And the work goes on from there.
  await reps.fill("8");
  await expect.poll(() => draft(rel)[0].groups[0].exercises[0].sets[0].reps).toBe("8");
  await saved(page);
});

test("workouts and exercises are moved, joined, copied and deleted, and every deletion can be taken back", async ({ page }) => {
  test.setTimeout(150_000);
  const { coach, relationshipId: rel } = await coachAndTrainee();
  library(coach, ["תרגיל ראשון", "תרגיל שני", "תרגיל שלישי"]);
  await login(page, coach);
  await startFor(page, rel, /מתוכנית חדשה/);
  // One workout: still two visible buttons, and emptying it can be undone.
  await addExercises(page, ["תרגיל ראשון", "תרגיל שני", "תרגיל שלישי"], "הוספת 3 תרגילים");
  const a = card(page, "A"), order = () => a.locator(".pp-ex__t b").allTextContents();
  await expect(a.getByRole("button", { name: "שכפול אימון A" })).toBeVisible();
  await a.getByRole("button", { name: "מחיקת אימון A" }).click();
  await expect(a).toContainText("עוד אין תרגילים");
  await undo(page);
  await expect.poll(order).toEqual(["תרגיל ראשון", "תרגיל שני", "תרגיל שלישי"]);

  // By keyboard, by dragging and from the menu.
  const grip = (name: string) => a.getByRole("button", { name: new RegExp(`שינוי המקום של ${name}`) });
  await grip("תרגיל שלישי").focus();
  await page.keyboard.press("ArrowUp"); await page.keyboard.press("ArrowUp");
  await expect.poll(order).toEqual(["תרגיל שלישי", "תרגיל ראשון", "תרגיל שני"]);
  await expect(grip("תרגיל שלישי")).toBeFocused();
  await grip("תרגיל שלישי").scrollIntoViewIfNeeded();
  await page.evaluate(() => scrollBy(0, 120));
  const from = (await grip("תרגיל שלישי").boundingBox())!, to = (await a.locator(".pp-block").nth(1).boundingBox())!;
  await page.mouse.move(from.x + 10, from.y + 10); await page.mouse.down();
  await page.mouse.move(from.x + 10, from.y + 60, { steps: 4 }); await page.mouse.move(from.x + 10, to.y + to.height / 2 + 20, { steps: 6 }); await page.mouse.up();
  await expect.poll(order).toEqual(["תרגיל ראשון", "תרגיל שלישי", "תרגיל שני"]);
  const menu = async (name: string, item: string | RegExp) => { await a.getByRole("button", { name: `עוד אפשרויות, ${name}` }).click(); await page.getByRole("dialog").getByRole("button", { name: item }).click(); };
  await menu("תרגיל שלישי", "להזיז למטה");
  await expect.poll(order).toEqual(["תרגיל ראשון", "תרגיל שני", "תרגיל שלישי"]);

  await menu("תרגיל ראשון", "סופר סט עם תרגיל שני");
  await expect(a).toContainText("סופר סט, מבצעים ברצף");
  await menu("תרגיל שני", /שלושה ברצף, יחד עם תרגיל שלישי/);
  await expect(a.locator(".pp-block")).toHaveCount(1);
  await menu("תרגיל שני", "למעלה בתוך הרצף");
  await expect.poll(order).toEqual(["תרגיל שני", "תרגיל ראשון", "תרגיל שלישי"]);
  await menu("תרגיל ראשון", "מחיקה מהאימון");
  await expect(a).toContainText("סופר סט, מבצעים ברצף"); // two are left
  await undo(page);
  await expect(a).toContainText("שלושה ברצף");
  await expect.poll(order).toEqual(["תרגיל שני", "תרגיל ראשון", "תרגיל שלישי"]);
  await a.getByRole("button", { name: "פירוק" }).click();
  await expect(a.locator(".pp-block")).toHaveCount(3);

  await a.getByRole("button", { name: "שכפול אימון A" }).click();
  await expect(card(page, "B").locator(".pp-ex")).toHaveCount(3);
  await addWorkout(page);
  await show(page, "A");
  await a.getByRole("button", { name: "מחיקת אימון A" }).click();
  await expect(page.locator(".pp-day")).toHaveCount(2);
  await undo(page);
  await expect(page.locator(".pp-day")).toHaveCount(3);
  await expect.poll(() => draft(rel).length).toBe(3);
  const ids = draft(rel).map((w: { id: string }) => w.id);
  expect(new Set(ids).size).toBe(3);
  expect(draft(rel).map((w: { key: string }) => w.key)).toEqual(["A", "B", "C"]);

  // An empty workout is named before sending, with both ways out. A wrong number is led to.
  await askSend(page);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("באימון C עוד אין תרגילים");
  await dialog.getByRole("button", { name: "מחיקת אימון C" }).click();
  await show(page, "A");
  const reps = a.getByRole("textbox", { name: "חזרות, תרגיל שלישי", exact: true });
  await reps.fill(""); await reps.pressSequentially("אבx");
  await expect(reps).toHaveValue("אבx"); // it is not thrown away in silence
  await expect(reps).toHaveAttribute("aria-invalid", "true");
  await reps.fill("");
  await askSend(page);
  await expect(reps).toBeFocused();
  await expect(page.locator("[data-gap-note]")).toBeVisible();
  await expect(page.getByText("NaN")).toHaveCount(0);
  await reps.fill("12");
  const sets = a.getByRole("textbox", { name: "סטים, תרגיל שלישי", exact: true });
  await sets.fill(""); await sets.blur();
  await expect(sets).toHaveValue("3"); // an empty number of sets loses nothing

  // The whole draft can go, and come back.
  await page.getByRole("button", { name: "עוד אפשרויות לתוכנית" }).click();
  await page.getByRole("button", { name: /^מחיקת הטיוטה/ }).click();
  await expect(page.getByRole("button", { name: "המשך לתרגילים" })).toBeVisible();
  expect(draft(rel)).toBeNull();
  await undo(page);
  await expect(page.locator(".pp-day")).toHaveCount(2);
  expect(draft(rel)).toHaveLength(2);
});

test("a program saved for reuse is copied for someone else, looked at, and taken off the list", async ({ page }) => {
  test.setTimeout(120_000);
  const { coach, relationshipId: rel } = await coachAndTrainee();
  const other = await another(coach, "מתאמנת שנייה");
  library(coach, ["סקוואט סינתטי"]);
  await login(page, coach);
  await startFor(page, rel, /מתוכנית חדשה/);
  await addExercises(page, ["סקוואט סינתטי"]);
  await askSend(page);
  await page.getByRole("dialog").getByLabel(/שם התוכנית/).fill("בסיס לכולן");
  await page.getByRole("dialog").getByText("לשמור גם לשימוש חוזר").click();
  await page.getByRole("dialog").getByRole("button", { name: /^שליחה ל/ }).click();
  await page.getByRole("link", { name: "תוכנית למתאמן אחר" }).click();
  await unfold(page, "תוכניות לשימוש חוזר");
  await page.locator(".pp-reuse").getByRole("link", { name: /בסיס לכולן/ }).click();
  await expect(page.getByRole("heading", { name: "בסיס לכולן" })).toBeVisible();
  await expect(page.locator("main input, main textarea")).toHaveCount(0);
  await auditState(page, "a program to read"); await reflow(page, "a program to read");
  await page.getByRole("link", { name: "להתחיל ממנה תוכנית" }).click();
  await page.getByRole("link", { name: /מתאמנת שנייה/ }).click();
  await expect(page.getByRole("radio", { name: /בסיס לכולן/ })).toBeChecked();
  await page.getByRole("button", { name: "המשך לתרגילים" }).click();
  await card(page, "A").getByRole("textbox", { name: "חזרות, סקוואט סינתטי", exact: true }).fill("5");
  await send(page);
  expect(workouts(other.id)[0].groups[0].exercises[0].sets[0].reps).toBe(5);
  expect(workouts(rel)[0].groups[0].exercises[0].sets[0].reps).toBe(10); // the source stays as it was
  await page.goto("/coach/programs");
  await unfold(page, "תוכניות לשימוש חוזר");
  await page.getByRole("button", { name: "הסרת בסיס לכולן מהרשימה" }).click();
  await expect(page.locator(".pp-reuse")).toHaveCount(0);
  await undo(page);
  await expect(page.locator(".pp-reuse li")).toHaveCount(1);
  // An exercise that is not in the library is added on the way, and a swap keeps the numbers.
  await startFor(page, rel, /מהתוכנית הנוכחית/);
  await card(page, "A").getByRole("button", { name: "עוד אפשרויות, סקוואט סינתטי" }).click();
  await page.getByRole("button", { name: "החלפה בתרגיל אחר" }).click();
  await page.locator("#pp-q").fill("היפ תראסט חדש");
  await page.getByRole("button", { name: /כתרגיל חדש/ }).click();
  await expect(page.locator("#pp-new-area")).toHaveValue("רגליים"); // as the one it replaces
  await page.locator("#pp-new-area").selectOption("");
  await page.getByRole("dialog").getByRole("button", { name: "שמירה ובחירה" }).click();
  await expect(page.locator("#pp-new-area")).toBeFocused();
  await page.locator("#pp-new-area").selectOption("רגליים");
  await page.getByRole("dialog").getByRole("button", { name: "שמירה ובחירה" }).click();
  await expect(card(page, "A")).toContainText("היפ תראסט חדש");
  await expect(card(page, "A").getByRole("textbox", { name: "חזרות, היפ תראסט חדש", exact: true })).toHaveValue("10");
  await expect.poll(() => draft(rel)[0].groups[0].exercises[0].name).toBe("היפ תראסט חדש");
});

test("a light week is one press, and is marked as one", async ({ page }) => {
  const { coach, relationshipId: rel } = await coachAndTrainee();
  const { programId } = await workoutToday(coach, rel);
  await login(page, coach);
  await startFor(page, rel, /מהתוכנית הנוכחית/);
  await page.getByRole("button", { name: "עוד אפשרויות לתוכנית" }).click();
  await page.getByRole("button", { name: /^שבוע הקלה/ }).click();
  await expect(page.getByRole("textbox", { name: "סטים, סקוואט בדיקה", exact: true })).toHaveValue("1");
  await undo(page);
  await expect(page.getByRole("textbox", { name: "סטים, סקוואט בדיקה", exact: true })).toHaveValue("2");
  await page.getByRole("button", { name: "עוד אפשרויות לתוכנית" }).click();
  await page.getByRole("button", { name: /^שבוע הקלה/ }).click();
  await send(page);
  expect(sql(`select count(*) from deload_approvals d join program_assignments a on a.program_id=d.program_id and a.program_version=d.version where a.relationship_id='${rel}' and a.ended_at is null`)).toBe("1");
  expect(sql(`select jsonb_array_length(workouts->0->'groups'->0->'exercises'->0->'sets') from program_versions where program_id='${programId}' and version=1`)).toBe("2");
});

test("every area of the exercise library can be reached: in sight with a mouse, by a swipe on a phone", async ({ page }) => {
  const { coach, relationshipId: rel } = await coachAndTrainee();
  const areas = ["בטן", "גב", "גמישות ושחרור", "חזה", "חימום וסיבולת", "ידיים", "ישבן", "כתפיים", "רגליים", "שיקום ומניעה"];
  areas.forEach((area, i) => library(coach, [`תרגיל סינתטי ${i}`], area));
  await login(page, coach);
  await startFor(page, rel, /מתוכנית חדשה/);
  await openPicker(page);
  const row = page.getByRole("group", { name: "אזור בגוף" }), mouse = await page.evaluate(() => matchMedia("(hover: hover) and (pointer: fine)").matches);
  await expect(row.getByRole("button")).toHaveCount(areas.length + 1);
  const hidden = () => row.evaluate((r) => { const box = r.getBoundingClientRect(); return [...r.children].filter((c) => { const b = c.getBoundingClientRect(); return b.left < box.left - 1 || b.right > box.right + 1 || b.bottom > box.bottom + 1; }).length; });
  if (mouse) for (const width of [1280, 700, 390]) { await page.setViewportSize({ width, height: 800 }); expect(await hidden(), `hidden at ${width}`).toBe(0); }
  else expect(await row.evaluate((r) => getComputedStyle(r).overflowX)).toBe("auto");
  await row.getByRole("button", { name: areas.at(-1)! }).click();
  await expect(page.locator(".pp-list").getByText("תרגיל סינתטי 9")).toBeVisible();
  if (process.env.SHOT) await page.setViewportSize({ width: 1140, height: 900 }).then(() => page.screenshot({ path: process.env.SHOT }));
});
