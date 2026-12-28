import { expect, test } from "./test";
import type { Locator, Page } from "./test";
import { admin, coachAndTrainee, extraRoster, login, rpc, sql, workoutToday } from "./fixtures";
import { randomUUID } from "node:crypto";

const WIDTHS = [320, 390, 768, 1024, 1440];
const CONTROLS = ":is(h1,h2,a,button,input:not([type=hidden]),select,textarea)";
type Box = { x: number; y: number; w: number; h: number; name: string };
const boxes = (scope: Locator) => scope.evaluate((root, sel) => [...root.querySelectorAll<HTMLElement>(sel)].filter((e) => e.getClientRects().length && !e.closest(".undo-region,.sr-only,[aria-hidden=true]"))
  .map((e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height), name: e.tagName + " " + (e.id || e.textContent!.slice(0, 20)) }; }), CONTROLS) as Promise<Box[]>;

/**
 * What a press says never moves what was pressed or its neighbours, stands clear of them, and stays on the screen.
 * `scope` is the header, the row or the form of the button.
 */
async function inPlace(page: Page, label: string, scope: Locator, press: () => Promise<void>, text: string | RegExp, working?: () => Promise<void>) {
  const before = await boxes(scope), still = async (when: string) => {
    const now = await boxes(scope);
    const moved = before.flatMap((b, i) => { const a = now[i]; return a && Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.w - b.w), Math.abs(a.h - b.h)) > 1 ? [`${b.name}: ${b.x},${b.y} ${b.w}x${b.h} to ${a.x},${a.y} ${a.w}x${a.h}`] : []; });
    expect(moved, `${label} moved ${when}`).toEqual([]);
  };
  await press();
  if (working) { await working(); await still("while it works"); }
  const said = page.locator(".said > p, .undo-bar").filter({ hasText: text });
  await expect(said, label).toBeVisible();
  await still("with the result");
  const box = (await said.boundingBox())!, width = page.viewportSize()!.width;
  expect(box.x, `${label} inside the screen`).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, `${label} inside the screen`).toBeLessThanOrEqual(width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${label} overflow`).toBeLessThanOrEqual(0);
  const fixed = await said.evaluate((e) => getComputedStyle(e).position === "fixed");
  if (fixed) { // Above the bottom bar, not on it.
    const nav = await page.locator(".bottomnav").boundingBox().catch(() => null);
    if (nav) expect(box.y + box.height, `${label} above the bottom bar`).toBeLessThanOrEqual(nav.y);
  } else {
    const top = box.y + await page.evaluate(() => scrollY);
    for (const c of await boxes(scope)) {
      const gap = Math.max(c.x - (box.x + box.width), box.x - (c.x + c.w), c.y - (top + box.height), top - (c.y + c.h));
      expect(gap, `${label} is clear of ${c.name}`).toBeGreaterThanOrEqual(4);
    }
  }
}
/** The next requests of the page are lost on the way. */
const cut = (page: Page) => page.route("**/*", (route) => route.request().method() === "POST" ? route.abort() : route.fallback());
const mend = (page: Page) => page.unroute("**/*");
const LOST = /לא התקבל|לא נשלח|לא הצלח|חיבור|נסות שוב/;

test("the export button in the header, at every width", async ({ page }) => {
  test.setTimeout(180_000);
  const { coach } = await coachAndTrainee();
  await rpc(admin, "grant_owner_v1", { p_profile_id: coach.id });
  await login(page, coach);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/coach/clients");
    const header = page.locator(".page-head"), button = header.getByRole("button", { name: "ייצוא לאקסל" });
    let go = () => {};
    const wait = new Promise<void>((r) => { go = r; });
    // The file itself is tested elsewhere. Here only what the page says about it, so the limit on files per hour is left alone.
    await page.route("**/api/v1/exports", async (route) => { await wait; await route.fulfill({ json: { preview: "p", rowCount: 1234, parts: 1, downloadToken: "t" } }); });
    await page.route("**/api/v1/exports/*/download", (route) => route.fulfill({ body: "x" }));
    await inPlace(page, `export ${width}`, header, () => button.click(), /הרשימה ירדה/, async () => { await expect(header.getByRole("button", { name: "מכינה קובץ…" })).toBeVisible(); setTimeout(go, 300); });
    await page.unroute("**/api/v1/exports");
    await page.getByRole("button", { name: "סגירת ההודעה" }).click();
    await expect(page.locator(".undo-bar")).toHaveCount(0);
    await page.route("**/api/v1/exports", (route) => route.abort());
    await inPlace(page, `failed export ${width}`, header, () => button.click(), /.{8,}/);
    await expect(page.locator("[role=alert] > .undo-bar"), "a failure is said at once, and stays").toBeVisible();
    await page.unroute("**/api/v1/exports");
  }
});

test("a row, a form and a card that fail say so on a line of their own", async ({ page }) => {
  test.setTimeout(240_000);
  const { coach, relationshipId: id } = await coachAndTrainee();
  extraRoster(coach, 1);
  await rpc(admin, "grant_owner_v1", { p_profile_id: coach.id });
  sql(`insert into notifications(recipient_id,relationship_id,kind,dedupe_key,urgency) values('${coach.id}','${id}','inactivity','${randomUUID()}','attention')`);
  await login(page, coach);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/coach");
    const row = page.locator(".queue > li:visible").filter({ hasText: "ללא פעילות" }).first();
    await cut(page);
    await inPlace(page, `home row ${width}`, row, () => row.getByRole("button", { name: /^טופל/ }).click(), LOST);
    await mend(page);
    await page.goto(`/coach/clients/${id}?tab=membership`);
    const contact = page.locator("form").filter({ has: page.locator("#cc-n") });
    await page.locator("details").filter({ has: page.locator("#cc-n") }).evaluate((d: HTMLDetailsElement) => { d.open = true; });
    await cut(page);
    await inPlace(page, `contact ${width}`, contact, () => contact.getByRole("button", { name: "שמירת פרטי קשר" }).click(), LOST);
    await mend(page);
  }
});

test("the trainee's buttons", async ({ page }) => {
  test.setTimeout(240_000);
  const { coach, trainee, relationshipId: id } = await coachAndTrainee();
  sql(`insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months,status) values('${id}','basic',or_private.today()-5,or_private.today()+85,3,'active')`);
  await workoutToday(coach, id);
  await login(page, trainee);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/app");
    const start = page.getByRole("button", { name: "התחלת אימון" }).first();
    await cut(page);
    await inPlace(page, `start ${width}`, start.locator(".."), () => start.click(), LOST);
    await mend(page);
  }
});

test("a refused sign-in stands clear of the fields and the button", async ({ page }) => {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/login");
    await page.getByLabel("אימייל").fill("nobody@e2e.or.test");
    await page.getByLabel("סיסמה").fill("wrong-password-1");
    await page.getByRole("button", { name: "כניסה" }).click();
    const said = page.locator("main").getByRole("alert").first();
    await expect(said).toBeVisible();
    await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)).then(() => true));
    const box = (await said.boundingBox())!;
    for (const c of await page.locator("main form :is(input:not([type=hidden]),button)").all()) {
      const b = await c.boundingBox();
      if (b && b.width > 1) expect(Math.max(b.y - (box.y + box.height), box.y - (b.y + b.height)), `${width}`).toBeGreaterThanOrEqual(4);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});
