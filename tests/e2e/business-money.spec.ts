import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { reflow } from "../accessibility/check";
import { coachAndTrainee, login, sql, type Account } from "./fixtures";

/** An owner with one trainee of a name of her own, whose first period is due since `ago` days. */
async function business(price: number | null = 40000, ago = 10) {
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  const name = "בדיקת כסף " + randomUUID().slice(0, 6), membership = randomUUID();
  sql(`insert into or_private.owner_grants(profile_id) values('${coach.id}') on conflict do nothing;
    update public.profiles set display_name='${name}' where id='${trainee.id}';
    update public.onboarding set full_name='${name}' where relationship_id='${relationshipId}'`);
  sql(`insert into public.memberships(id,relationship_id,tier,starts_on,ends_on,initial_months,status,plan_version_id,price_minor,currency)
    values('${membership}','${relationshipId}','basic',or_private.today()-${ago},or_private.today()+80,3,'active',${price === null ? "null" : "(select id from public.plan_versions where price_basis is null order by id limit 1)"},${price ?? "null"},${price === null ? "null" : "'ILS'"})`);
  return { coach, trainee, relationshipId, membership, name };
}
/** What the coach's answer "not paid" leaves behind. Until then a period is no debt. */
const unpaid = (membership: string) => sql(`update public.membership_charges set owed_at=clock_timestamp() where membership_id='${membership}' and due_on<=or_private.today()`);
const confirmed = (a: Account) => sql(`update auth.sessions set aal='aal2',factor_at=now() where user_id='${a.id}'`);
const paid = (id: string) => sql(`select count(*)||'|'||coalesce(sum(amount_minor),0) from payment_records where relationship_id='${id}' and reversed_at is null`);
const asked = (page: Page, name: string) => page.locator("section[aria-labelledby=ask-t] li").filter({ hasText: name });
const owed = (page: Page, name: string) => page.locator("section[aria-labelledby=open-t] li").filter({ hasText: name });

test("one short press records the expected amount, today, and can be taken back", async ({ page }) => {
  test.setTimeout(120000);
  const { coach, relationshipId, membership, name } = await business();
  unpaid(membership);
  await login(page, coach);
  await page.goto("/coach/reports?view=payments");
  const row = owed(page, name);
  await expect(row).toContainText("400");
  await reflow(page, "payments");
  // No authentication-app code: the amount is the agreed one. Two presses in a row are one payment.
  await row.getByRole("button", { name: /^התקבל/ }).dblclick();
  await expect(page.getByText(`נרשם: ${name}`, { exact: false })).toBeVisible();
  await expect(row).toHaveCount(0);
  expect(paid(relationshipId)).toBe("1|40000");
  expect(sql(`select received_on=or_private.today() from payment_records where relationship_id='${relationshipId}'`)).toBe("t");
  await expect(page.locator(".rp-money li").filter({ hasText: name })).toContainText("400");
  await page.getByRole("button", { name: "ביטול", exact: true }).click();
  await expect(owed(page, name)).toBeVisible();
  expect(paid(relationshipId)).toBe("0|0");
});

test("two devices record one payment, and another amount asks for the code", async ({ page, browser }) => {
  test.setTimeout(150000);
  const { coach, relationshipId, membership, name } = await business();
  unpaid(membership);
  await login(page, coach);
  await page.goto("/coach/reports?view=payments");
  const second = await (await browser.newContext({ storageState: await page.context().storageState(), baseURL: new URL(page.url()).origin })).newPage();
  await second.goto("/coach/reports?view=payments");
  await expect(owed(second, name)).toBeVisible();

  const row = owed(page, name);
  await row.getByRole("button", { name: /^שינוי/ }).click();
  await row.getByLabel("כמה התקבל בשקלים").fill("150");
  await expect(row).toContainText(/יישארו פתוחים \u200f?250/);
  await expect(row.getByLabel("קוד מאפליקציית האימות")).toBeVisible();
  await expect(row.getByRole("button", { name: "רישום התשלום" })).toHaveCount(0);
  // The expected amount on another day and in another way needs no code.
  await row.getByLabel("כמה התקבל בשקלים").fill("400");
  await row.getByLabel("באיזה תאריך").fill(sql("select or_private.today()-1"));
  await row.getByLabel("איך שולם").selectOption("cash");
  await row.getByRole("button", { name: "רישום התשלום" }).click();
  await expect(row).toHaveCount(0);
  expect(sql(`select method||' '||(or_private.today()-received_on) from payment_records where relationship_id='${relationshipId}'`)).toBe("cash 1");

  await owed(second, name).getByRole("button", { name: /^התקבל/ }).click();
  await expect(owed(second, name)).toHaveCount(0);
  expect(paid(relationshipId)).toBe("1|40000");
  await second.context().close();
});

test("a period is worked out from the price and the dates, and is no debt until the coach answers", async ({ page }) => {
  test.setTimeout(150000);
  const { coach, relationshipId, name } = await business();
  await login(page, coach);
  await page.goto("/coach/reports?show=debt");
  await expect(page.getByRole("dialog").getByRole("heading", { level: 2 })).toBeVisible();
  await expect(page.getByRole("dialog").locator("li").filter({ hasText: name })).toHaveCount(0);
  await page.goto("/coach/reports?view=payments");
  const row = asked(page, name), undo = page.getByRole("button", { name: "ביטול", exact: true });
  await expect(row).toContainText("400");
  await expect(row).toContainText("לפי המחיר שסוכם למסגרת");
  await expect(owed(page, name)).toHaveCount(0);
  await reflow(page, "periods to confirm");
  // Nothing to collect. No code, and it can be taken back.
  await row.getByRole("button", { name: /^לא צריך/ }).click();
  await expect(row).toHaveCount(0);
  await undo.click();
  await expect(row).toBeVisible();
  // Not paid yet: from here on it is a debt.
  await row.getByRole("button", { name: /^לא שולם/ }).click();
  await expect(owed(page, name)).toBeVisible();
  await undo.click();
  await expect(row).toBeVisible();
  // Received: on the day the period began, not in this month's income.
  await row.getByRole("button", { name: /^התקבל/ }).click();
  await expect(row).toHaveCount(0);
  expect(paid(relationshipId)).toBe("1|40000");
  expect(sql(`select or_private.today()-received_on from payment_records where relationship_id='${relationshipId}'`)).toBe("10");
});

test("on the client's card: a missing amount is decided, a part is paid, and a payment is refunded and cancelled", async ({ page }) => {
  test.setTimeout(180000);
  const { coach, relationshipId } = await business(null);
  await login(page, coach);
  confirmed(coach);
  await page.goto(`/coach/clients/${relationshipId}?tab=membership`);
  const box = page.locator("section[aria-labelledby=cpay-t]"), missing = box.locator("section[aria-labelledby=unk-t] li");
  await expect(missing).toContainText("המסגרת נפתחה בלי מחיר");
  await missing.getByRole("button", { name: /קביעת סכום/ }).first().click();
  await missing.getByLabel(/כמה סוכם/).fill("300");
  await missing.getByRole("button", { name: "קביעת הסכום" }).click();
  await expect(missing.getByRole("alert")).toContainText("חסרה סיבה");
  await missing.getByLabel("סיבה").fill("סוכם בטלפון");
  await missing.getByRole("button", { name: "קביעת הסכום" }).click();
  // A sum is not an answer to whether it was paid.
  const ask = box.locator("section[aria-labelledby=ask-t] li"), open = box.locator("section[aria-labelledby=open-t] li");
  await expect(ask).toContainText("300");
  await expect(open).toHaveCount(0);
  await ask.getByRole("button", { name: /^לא שולם/ }).click();
  await expect(open).toContainText("300");
  await open.getByRole("button", { name: /^שינוי/ }).click();
  await open.getByLabel("כמה התקבל בשקלים").fill("100");
  await open.getByRole("button", { name: "רישום התשלום" }).click();
  await expect(open).toContainText("שולמו");
  await expect(open.locator(".ch-row__sum")).toContainText("200");
  expect(paid(relationshipId)).toBe("1|10000");
  // The history sits below, with every action it had.
  const entry = box.locator(".rp-money > li").first();
  await expect(entry).toContainText("100");
  await entry.getByText("החזר", { exact: true }).click();
  await entry.getByLabel("סכום החזר").fill("40");
  await entry.getByLabel("סיבת החזר").fill("החזר חלקי");
  await entry.getByText("אישור החזר").click();
  await expect(open.locator(".ch-row__sum")).toContainText("240");
  // A refund is cancelled from the list of the period.
  await page.goto("/coach/reports?view=payments");
  const refund = page.locator(".rp-money li").filter({ has: page.locator(`a[href*="${relationshipId}"]`) }).filter({ has: page.locator(".rp-money__v", { hasText: "הוחזרו" }) });
  await refund.getByText("ביטול ההחזר", { exact: true }).click();
  await refund.getByLabel(/סיבת/).fill("נרשם בטעות");
  await refund.getByRole("button", { name: /אישור/ }).click();
  await expect.poll(() => sql(`select count(*) from payment_refunds r join payment_records p on p.id=r.payment_id where p.relationship_id='${relationshipId}' and r.reversed_at is null`)).toBe("0");
  await reflow(page, "payments after a refund");
});

test("the overview: figures open their rows, periods, the chart as a table, and one Excel file with the same numbers", async ({ page }, info) => {
  test.setTimeout(180000);
  const { coach, relationshipId, name } = await business();
  sql(`insert into payment_records(id,relationship_id,amount_minor,currency,method,received_on,recorded_by,request,external_reference) values
    (gen_random_uuid(),'${relationshipId}',12345,'ILS','cash',or_private.today(),'${coach.id}','{}','REF-${relationshipId.slice(0, 8)}')`);
  await login(page, coach);
  await page.goto("/coach/reports");
  await reflow(page, "overview");
  const figure = page.locator('[data-drill="income"]').first(), shown = (await figure.locator("b").innerText()).replace(/[^\d.,]/g, "");
  await figure.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { level: 2 })).toContainText(shown);
  await expect(dialog).toContainText("איך זה נספר");
  await expect(dialog.locator("li").filter({ hasText: name })).toContainText("123.45");
  await reflow(page, "income rows");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page).not.toHaveURL(/show=/);
  await expect(figure).toBeFocused();
  // The other figures, by address: each says how it is counted, and Back closes it.
  for (const show of ["debt", "active", "joined", "left", "ending", "attendance", "contact"]) {
    await page.goto(`/coach/reports?show=${show}`);
    await expect(dialog).toContainText("איך זה נספר");
  }
  await page.goto("/coach/reports?show=more");
  await expect(dialog).toContainText("מחיר המסגרות שהתחילו בתקופה");
  await dialog.getByRole("link", { name: "ליווי Basic" }).click();
  await expect(dialog.getByRole("link", { name: "ליווי Basic" })).toHaveAttribute("aria-current", "true");

  await page.goto("/coach/reports");
  await page.getByRole("button", { name: "הצגה כטבלה" }).click();
  await expect(page.locator(".rp-table tbody tr").first()).toContainText("עד היום");
  await page.getByRole("navigation", { name: "תקופה" }).getByRole("link", { name: "אחר" }).click();
  await page.getByLabel("מתאריך").fill("1999-01-01");
  await page.getByLabel("עד תאריך").fill("1999-01-31");
  await page.getByRole("button", { name: "הצגה", exact: true }).click();
  await expect(page.locator('[data-drill="income"]').first()).toContainText("לא נרשמו תשלומים");
  await expect(page.locator('[data-drill="attendance"]').first()).toContainText("לא נקבעו אימונים בתקופה");

  await page.goto("/coach/reports");
  await page.getByRole("button", { name: "ייצוא לאקסל" }).click();
  await expect(dialog.locator("input:checked")).toHaveCount(3);
  const [file] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "הורדת הקובץ" }).click()]);
  await expect(dialog.getByRole("status")).toContainText("הקובץ ירד");
  const path = info.outputPath("business.xlsx");
  await file.saveAs(path);
  const part = (n: string) => execFileSync("unzip", ["-p", path, n], { encoding: "utf8", maxBuffer: 1 << 27 });
  expect([...part("xl/workbook.xml").matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1])).toEqual(["מתאמנים", "תשלומים", "אימונים"]);
  const rows = [...part("xl/worksheets/sheet2.xml").matchAll(/<row .*?<\/row>/gs)].slice(1).map((r) => Object.fromEntries(
    [...r[0].matchAll(/<c r="([A-Z]+)\d+"[^>]*>(.*?)<\/c>/gs)].map((c) => [c[1], [...c[2].matchAll(/>([^<]*)</g)].map((t) => t[1]).join("")])));
  // A refund is a negative line, so the column adds up to the figure on the screen.
  const total = rows.filter((r) => r.E === "ILS").reduce((n, r) => n + Math.round(Number(r.D) * 100), 0) / 100;
  const now = (await figure.locator("b").innerText()).split("ועוד")[0].replace(/[^\d.]/g, "");
  expect(total).toBe(Number(now));
  expect(rows.some((r) => r.B === name && r.D === "123.45" && r.H === `REF-${relationshipId.slice(0, 8)}`)).toBe(true);
  const everything = [1, 2, 3].map((n) => part(`xl/worksheets/sheet${n}.xml`)).join("");
  expect(everything).not.toMatch(/@e2e|972500000000|טלפון|אימייל|כאב|בריאות/);
});

test("who to contact: the reason in words, put off with a day and taken back, and the clients list in one press", async ({ page }) => {
  test.setTimeout(150000);
  const { coach, relationshipId, membership, name } = await business(40000, 30);
  unpaid(membership);
  await login(page, coach);
  await page.goto("/coach/reports?show=contact");
  const row = page.getByRole("dialog").locator(".rp-people > li").filter({ hasText: name });
  await expect(row).toContainText(/תשלום פתוח כבר 30 יום|עוד אין/);
  await reflow(page, "contact list");
  await row.getByRole("button", { name: /לדחות/ }).click();
  await row.getByRole("button", { name: "לשבוע" }).click();
  await expect(row).toBeHidden();
  expect(sql(`select count(*)>0 and bool_and((snoozed_until at time zone 'Asia/Jerusalem')::date=or_private.today()+7) from notifications where relationship_id='${relationshipId}' and kind='contact_later'`)).toBe("t");
  await page.getByRole("button", { name: "ביטול", exact: true }).click();
  await expect(row).toBeVisible();
  await page.goto("/coach/clients?q=" + encodeURIComponent(name));
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "ייצוא לאקסל" }).click()]);
  expect(file.suggestedFilename()).toMatch(/\.xlsx$/);
  await expect(page.getByText("הרשימה ירדה, שורה אחת.")).toBeVisible();
  await page.goto(`/coach/clients/${relationshipId}?tab=membership`);
  await page.getByRole("button", { name: "חידוש מסגרת" }).click();
  await expect(page.getByRole("dialog")).toContainText(/במחיר שסוכם|לא סוכם מחיר/);
});
