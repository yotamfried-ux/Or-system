import { expect, test } from "./test";
import { coachAndTrainee, login } from "./fixtures";
import { auditState, reflow } from "../accessibility/check";

// The two menus of the phone open over the page, and every ordinary way out closes them.
test("the landing menu closes by its button, a tap outside, Escape, reading on and a choice", async ({ page, isMobile }) => {
  await page.goto("/");
  if (!isMobile) { // a computer shows the places in the bar itself
    await expect(page.locator(".v5-lp-menu")).toBeHidden();
    await expect(page.locator(".v5-lp-pill__links a").first()).toBeVisible();
    return;
  }
  const button = page.locator(".v5-lp-menu > summary"), panel = page.locator(".v5-lp-menu__panel");
  // The ways out arrive with the code of the page; the button itself works before it.
  await expect(async () => { await button.tap(); await expect(panel).toBeVisible({ timeout: 1000 }); await page.keyboard.press("Escape"); await expect(panel).toBeHidden({ timeout: 1000 }); }).toPass();
  await button.tap();
  await expect(panel).toBeVisible();
  const box = (await panel.boundingBox())!, screen = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(screen.width); expect(box.y + box.height).toBeLessThanOrEqual(screen.height);
  await auditState(page, "landing menu");
  await button.tap(); await expect(panel).toBeHidden();
  await button.tap(); await expect(panel).toBeVisible();
  await page.touchscreen.tap(screen.width / 2, screen.height - 12); await expect(panel).toBeHidden();
  await button.tap(); await expect(panel).toBeVisible();
  await page.evaluate(() => window.scrollBy(0, 300)); await expect(panel).toBeHidden();
  await button.tap(); await panel.getByRole("link", { name: "היכרות" }).tap();
  await expect(panel).toBeHidden(); await expect(page.locator("#sec-about")).toBeInViewport();
  for (const link of await page.locator("a[href*='instagram.com']").all()) await expect(link).toHaveAttribute("href", "https://www.instagram.com/orzandbank0");
});

test("the coach's menu opens over the page and closes back to it", async ({ page, isMobile }) => {
  const { coach } = await coachAndTrainee();
  await login(page, coach);
  await page.goto("/coach/clients");
  if (!isMobile) { // a computer has the side menu
    await expect(page.getByRole("link", { name: "תפריט" })).toBeHidden();
    await expect(page.locator(".rail").getByRole("link", { name: "הגדרות" })).toBeVisible();
    return;
  }
  const open = page.getByRole("link", { name: "תפריט" }), menu = page.getByRole("dialog", { name: "תפריט" });
  await expect(async () => { await open.tap(); await expect(menu).toBeVisible({ timeout: 1500 }); }).toPass();
  await expect(page).toHaveURL(/\/coach\/clients$/);
  await auditState(page, "coach menu"); await reflow(page, "coach menu");
  await menu.getByRole("button", { name: "סגירה" }).tap(); await expect(menu).toHaveCount(0);
  await open.tap(); await page.touchscreen.tap(100, 60); await expect(menu).toHaveCount(0);
  await open.tap(); await menu.getByRole("link", { name: /הגדרות/ }).tap();
  await expect(page).toHaveURL(/\/coach\/settings/); await expect(menu).toHaveCount(0);
});

test("the calendar itself starts in the upper part of the screen", async ({ page, isMobile }) => {
  const { coach } = await coachAndTrainee();
  await login(page, coach);
  for (const view of ["day", "week", "month"]) {
    await page.goto(`/coach/calendar?view=${view}`);
    const top = await page.locator(".tg, .cal-rows, .mo").first().evaluate((e) => e.getBoundingClientRect().top - document.querySelector(".cal")!.getBoundingClientRect().top);
    expect(top, view).toBeLessThan(!isMobile ? 290 : view === "day" ? 210 : 140);
    for (const box of await page.locator(".cal-head").locator("a, button").evaluateAll((all) => all.map((e) => e.getBoundingClientRect()).map((r) => [r.width, r.height])))
      expect(Math.min(...box), `${view} ${box}`).toBeGreaterThanOrEqual(43.5);
  }
});
