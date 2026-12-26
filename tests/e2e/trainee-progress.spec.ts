import { expect, test, type Page } from "./test";
import { auditState, reflow } from "../accessibility/check";
import { coachAndTrainee, login, sql } from "./fixtures";
import { lifted, measuredWeekly, member } from "./progress-fixtures";

const part = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const card = (page: Page) => part(page, "מה למדוד היום");
const next = (page: Page) => page.getByRole("button", { name: "הבא", exact: true });
const today = "or_private.today()";

test("a first visit says what will come, and offers one step", async ({ page }) => {
  const { trainee } = await coachAndTrainee();
  await login(page, trainee);
  await page.goto("/app/progress");
  await expect(page.getByRole("heading", { name: "כאן רואים מה השתנה" })).toBeVisible();
  for (const name of ["התמדה", "כוח", "מדידות גוף", "תמונות"]) await expect(part(page, name)).toBeVisible();
  await expect(card(page)).toHaveCount(0); // The one step stands in the opening instead.
  await auditState(page, "progress, first visit"); await reflow(page, "progress, first visit");
  await page.getByRole("link", { name: "מדידה ראשונה" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("1 מתוך 7");
});

test("a little data is a starting point, and each part has its own state", async ({ page }) => {
  const { coach, trainee, relationshipId: id } = await coachAndTrainee();
  member(id); lifted(id, coach, 0); measuredWeekly(id, 1);
  await login(page, trainee);
  await page.goto("/app/progress");
  await expect(part(page, "התמדה")).toContainText("האימון של השבוע הושלם");
  await expect(part(page, "כוח")).toContainText("האימון הראשון עם התרגיל");
  await expect(part(page, "כוח")).toContainText("בחודש הבא תופיע כאן השוואה");
  await expect(part(page, "מדידות גוף")).toContainText("נקודת ההתחלה");
  await expect(part(page, "מדידות גוף")).toContainText("אחרי שלוש מדידות יופיע קו");
  await reflow(page, "progress, a little data");
});

test("a lot of data opens with what changed, and each part opens to its own page and back", async ({ page }) => {
  test.setTimeout(240000);
  const { coach, trainee, relationshipId: id } = await coachAndTrainee();
  const names = ["לחיצת חזה", ...Array.from({ length: 9 }, (_, i) => `תרגיל ${i + 1}`)];
  member(id); lifted(id, coach, 10, names); measuredWeekly(id, 14);
  await login(page, trainee);
  await page.goto("/app/progress");
  await expect(part(page, "התמדה")).toContainText("14 מתוך 14 אימונים ב־7 השבועות שלפני השבוע הזה");
  await expect(part(page, "התמדה").getByRole("listitem")).toHaveCount(8);
  // Today 14, two months ago 9.
  const then = sql(`select extract(month from ${today}-interval '2 months')::int`), month = new Intl.DateTimeFormat("he-IL", { month: "long" }).format(new Date(2026, Number(then) - 1, 5));
  await expect(part(page, "כוח").getByRole("listitem").first()).toContainText(new RegExp(`ב${month}( \\d{4})? היה 9`));
  await expect(part(page, "כוח").getByRole("listitem").first()).toContainText("14 ק״ג");
  await expect(part(page, "מדידות גוף")).toContainText(/ק״ג פחות מאז/);
  await auditState(page, "progress, a lot"); await reflow(page, "progress, a lot");

  await page.getByRole("link", { name: "כוח, הכול" }).click();
  await page.getByText("עוד 2 תרגילים").click();
  await page.getByRole("link", { name: "תרגיל 9", exact: true }).click();
  await expect(page.getByRole("heading", { name: "תרגיל 9" })).toBeVisible();
  await expect(page.locator("main")).toContainText("ל־14 ק״ג");
  await expect(page.getByRole("img", { name: /תרגיל 9/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "תרגיל 9", exact: true })).toHaveAttribute("aria-current", "true");
  await page.getByText("כל המספרים").click();
  await expect(page.locator("tbody tr")).toHaveCount(21);
  await auditState(page, "strength of one exercise"); await reflow(page, "strength of one exercise");
  await page.getByRole("link", { name: "חזרה" }).click();
  await expect(page).toHaveURL(/\/app\/progress$/);

  await page.getByRole("link", { name: "התמדה, הכול" }).click();
  await expect(part(page, "השבועות האחרונים").getByRole("listitem")).toHaveCount(11);
  await expect(page.getByRole("heading", { name: "איך זה נספר" })).toBeVisible();
  await page.goto("/app/progress?part=results");
  await expect(page.getByText("הקו: ממוצע של ארבע השקילות האחרונות", { exact: false })).toBeVisible();
  // An address of somebody else's exercise, or of nothing, shows one's own.
  await page.goto("/app/progress?part=strength&exercise=00000000-0000-4000-8000-000000000000");
  await expect(page.locator("main")).toContainText("ל־14 ק״ג");
});

test("a round stops in the middle and goes on the same day: saved, skipped and typed", async ({ page, context }) => {
  const { trainee, relationshipId: id } = await coachAndTrainee();
  member(id); measuredWeekly(id, 1, 35);
  await login(page, trainee);
  const saved = () => sql(`select coalesce(weight_kg::float8::text,'-')||' '||circumferences_cm::text from progress_metrics where relationship_id='${id}' and measured_on=${today}`);
  const value = page.locator("#ms-value");
  await page.goto("/app/progress");
  await expect(card(page)).toContainText("הגיע הזמן למדוד משקל והיקפים");
  await card(page).getByRole("link", { name: "מדידה" }).click();
  // No change: one press.
  await page.getByRole("button", { name: "בלי שינוי" }).click();
  await expect(page.getByRole("heading", { name: "חזה" })).toBeVisible();
  await expect(page.getByText("משקל: נשמר, בלי שינוי")).toBeVisible();
  expect(saved()).toBe("64 {}");
  await page.getByRole("button", { name: "דילוג" }).click();
  await expect(page.getByRole("heading", { name: "מותן" })).toBeVisible();
  // The connection is lost: it says so, keeps the number, and does not move on.
  await value.fill("71"); await context.setOffline(true); await value.press("Enter");
  await expect(page.locator(".ms [role=alert]")).toBeVisible();
  await expect(page.getByRole("heading", { name: "מותן" })).toBeVisible(); await expect(value).toHaveValue("71");
  expect(saved()).toBe("64 {}");
  await context.setOffline(false);
  // The browser is closed in the middle.
  await page.goto("/app/progress");
  await expect(card(page)).toContainText("מותן: המספר שהוקלד עוד לא נשמר");
  await card(page).getByRole("link", { name: "להמשיך" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("3 מתוך 7"); await expect(value).toHaveValue("71");
  await next(page).click(); await expect(page.getByRole("heading", { name: "בטן" })).toBeVisible();
  expect(saved()).toBe('64 {"waist": 71}');
  await page.goto("/app/progress");
  // The weight and the waist were saved, the chest was skipped.
  await expect(card(page)).toContainText("נשארו 4 מידות"); await expect(card(page)).toContainText("מה שכבר נמדד היום נשמר");
  await card(page).getByRole("link", { name: "להמשיך" }).click();
  await expect(page.getByRole("heading", { name: "בטן" })).toBeVisible();
  await expect(value).toBeFocused();
  for (const name of ["אגן", "ירך", "זרוע"]) { await page.getByRole("button", { name: "דילוג" }).click(); await expect(page.getByRole("heading", { name })).toBeVisible(); }
  await page.getByRole("button", { name: "דילוג" }).click();
  await expect(page.getByRole("heading", { name: "המדידה נשמרה" })).toBeFocused();
  await expect(page.locator("main")).toContainText("71 ס״מ");
  await auditState(page, "end of a round"); await reflow(page, "end of a round");
  await page.getByRole("link", { name: "להתקדמות שלי" }).click();
  await expect(card(page)).toContainText("המדידות מעודכנות");
});

test("only what is due is asked for, by keyboard alone, and motion is off for those who ask", async ({ page }) => {
  const { trainee, relationshipId: id } = await coachAndTrainee();
  member(id); measuredWeekly(id, 2, 8);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await login(page, trainee);
  await page.goto("/app/progress?part=measure");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("מדידה");
  await expect(page.locator("#ms-value")).toBeFocused();
  expect(await page.locator(".fig__band").evaluate((e) => parseFloat(getComputedStyle(e).transitionDuration))).toBeLessThan(.001);
  await page.keyboard.type("63.8"); await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "המדידה נשמרה" })).toBeFocused();
  expect(sql(`select weight_kg::float8 from progress_metrics where relationship_id='${id}' and measured_on=${today}`)).toBe("63.8");
  await page.getByRole("link", { name: "למדוד גם היקפים" }).click();
  await expect(page.getByRole("heading", { name: "חזה" })).toBeVisible();
});

test("a hidden weight is nowhere on the trainee's page, stays whole, and Or still sees it", async ({ page, context }) => {
  test.setTimeout(150000);
  const { coach, trainee, relationshipId: id } = await coachAndTrainee();
  member(id); measuredWeekly(id, 4, 8);
  // A weight that no other number on the page resembles.
  sql(`update progress_metrics set weight_kg=weight_kg+13.37 where relationship_id='${id}'`);
  await login(page, trainee);
  await page.goto("/app/progress?part=results");
  await expect(page.locator("main")).toContainText("77.37");
  const show = page.getByRole("switch", { name: "להציג את המשקל בדף ההתקדמות שלי" });
  await expect(show).toHaveAttribute("aria-checked", "true");
  await show.click(); await expect(show).toHaveAttribute("aria-checked", "false");
  await expect.poll(() => sql(`select hide_weight from trainee_preferences where relationship_id='${id}'`)).toBe("t");
  for (const path of ["", "?part=results", "?part=measure", "?part=entry", "?part=measure&all=1"]) {
    await page.goto("/app/progress" + path);
    // Not on the screen, and not in what was sent to the browser.
    expect(await page.content(), path).not.toMatch(/7[78]\.(37|62|87|12)/);
  }
  // Measuring goes on, and the reminder too.
  await page.goto("/app/progress"); await expect(card(page)).toContainText("הגיע הזמן למדוד משקל");
  await card(page).getByRole("link", { name: "מדידה" }).click();
  await expect(page.getByRole("button", { name: "בלי שינוי" })).toHaveCount(0);
  await page.fill("#ms-value", "76.91"); await page.getByRole("button", { name: "סיום" }).click();
  await expect(page.getByRole("heading", { name: "המדידה נשמרה" })).toBeVisible();
  await expect(page.locator("main")).not.toContainText("76.91");
  // A correction of the row leaves the weight as it is, and says so.
  await page.goto("/app/progress?part=results");
  await page.getByRole("button", { name: /עריכה: המדידה/ }).nth(1).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("המשקל מוסתר, והוא יישאר כפי שנשמר"); await expect(dialog.getByLabel("משקל (ק״ג)")).toHaveCount(0);
  await dialog.getByLabel("מותן (ס״מ)").fill("70"); await dialog.getByRole("button", { name: "שמירת התיקון" }).click();
  await expect(dialog).toHaveCount(0);
  expect(sql(`select weight_kg::float8||' '||(circumferences_cm->>'waist') from progress_metrics where relationship_id='${id}' and measured_on=${today}-8`)).toBe("77.37 70");
  await auditState(page, "body measurements without the weight");
  await context.clearCookies(); await login(page, coach);
  await page.goto(`/coach/clients/${id}?tab=tracking`);
  await expect(page.locator(".mv-now")).toContainText("משקל 76.91 ק״ג");
});
