import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const NO_DB_ROUTES = ["/accessibility", "/privacy", "/terms", "/login", "/register", "/reset"];
const DB_PUBLIC_ROUTES = ["/", "/online"];
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21aa"];

test.describe("IS 5568 / WCAG 2.1 AA — Public & Auth (No-DB)", () => {
  for (const route of NO_DB_ROUTES) {
    test(`axe (0 serious/critical), landmarks, skip link, footer link on ${route}`, async ({ page }) => {
      const res = await page.goto(route, { waitUntil: "domcontentloaded" });
      expect(res?.status(), `${route} HTTP status`).toBeLessThan(400);

      const meta = await page.evaluate(() => ({
        lang: document.documentElement.lang,
        dir: document.documentElement.dir,
        mainCount: document.querySelectorAll("main#main").length,
        skipHref: document.querySelector("a.skip")?.getAttribute("href") ?? null,
        footerA11yHref: document.querySelector("footer a[href='/accessibility']")?.getAttribute("href") ?? null,
      }));

      expect(meta.lang).toBe("he");
      expect(meta.dir).toBe("rtl");
      expect(meta.mainCount).toBe(1);
      expect(meta.skipHref).toBe("#main");
      expect(meta.footerA11yHref, `Footer must link to /accessibility on ${route}`).toBe("/accessibility");

      // First Tab must land on the skip link.
      await page.keyboard.press("Tab");
      const focusedClass = await page.evaluate(() => ({
        tag: document.activeElement?.tagName.toLowerCase() ?? "",
        cls: document.activeElement?.className ?? "",
        href: document.activeElement?.getAttribute("href") ?? "",
      }));
      expect(focusedClass.tag).toBe("a");
      expect(focusedClass.cls).toContain("skip");
      expect(focusedClass.href).toBe("#main");

      const results = await new AxeBuilder({ page: page as never })
        .withTags(WCAG_TAGS)
        .analyze();
      const blocking = results.violations.filter(
        (v) => v.impact === "critical" || v.impact === "serious",
      );
      expect(
        blocking,
        `Blocking axe violations on ${route}: ${JSON.stringify(
          blocking.map((v) => ({ id: v.id, nodes: v.nodes.slice(0, 3).map((n) => n.target) })),
        )}`,
      ).toEqual([]);
    });

    test(`320px viewport reflow (no horizontal scroll) on ${route}`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 844 });
      const res = await page.goto(route, { waitUntil: "domcontentloaded" });
      expect(res?.status(), `${route} HTTP status`).toBeLessThan(400);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `Horizontal overflow at 320px on ${route}`).toBeLessThanOrEqual(1);
    });
  }

  test("accessibility statement includes required IS 5568 fields and placeholders", async ({ page }) => {
    const res = await page.goto("/accessibility", { waitUntil: "domcontentloaded" });
    expect(res?.status()).toBe(200);
    const text = (await page.locator("main#main").innerText()).replace(/\s+/g, " ");
    expect(text).toContain("5568");
    expect(text).toContain("WCAG 2.1");
    expect(text).toContain("2026-12-19");
    expect(text).toContain("התאמות הנגישות");
    expect(text).toContain("מגבלות ידועות");
    expect(text).toContain("רכז/ת הנגישות");
    expect(text).toContain("להשלמה על ידי בעלת העסק");
  });
});

test.describe("IS 5568 / WCAG 2.1 AA — DB-backed routes (Task B / Cloud Build)", () => {
  for (const route of DB_PUBLIC_ROUTES) {
    test(`axe + footer link on DB-backed public route ${route}`, async ({ page }) => {
      test.skip(!process.env.OR_E2E_DB, "needs DB");
      await page.goto(route, { waitUntil: "networkidle" });
      const footerHref = await page.locator("footer a[href='/accessibility']").getAttribute("href");
      expect(footerHref).toBe("/accessibility");
      const results = await new AxeBuilder({ page: page as never })
        .withTags(WCAG_TAGS)
        .analyze();
      const blocking = results.violations.filter(
        (v) => v.impact === "critical" || v.impact === "serious",
      );
      expect(blocking).toEqual([]);
    });
  }

  test("Esc closes Radix Dialog and returns focus to trigger", async ({ page }) => {
    test.skip(!process.env.OR_E2E_DB, "needs DB");
    await page.goto("/coach/clients", { waitUntil: "networkidle" });
    const trigger = page.getByRole("button", { name: /הזמנת מתאמנת/ }).first();
    await trigger.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });
});
