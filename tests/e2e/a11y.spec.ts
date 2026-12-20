import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const PUBLIC_ROUTES = ["/", "/online", "/join", "/accessibility", "/login"];
const WIDTHS = [320, 375, 390, 430, 768, 1024, 1440, 1920];

test.describe("Accessibility & RTL Qualification (SI 5568 / WCAG 2.2 AA)", () => {
  for (const route of PUBLIC_ROUTES) {
    test(`axe WCAG 2.2 AA, landmarks, skip link, and RTL on ${route}`, async ({ page }) => {
      await page.goto(route, { waitUntil: "networkidle" });
      await page.evaluate(async () => {
        const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        const step = Math.max(240, Math.round(window.innerHeight * 0.75));
        for (let y = 0; y <= maxY; y += step) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 50));
        }
        window.scrollTo(0, maxY);
        await new Promise((r) => setTimeout(r, 450));
        window.scrollTo(0, 0);
        await document.fonts.ready;
        await Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined)));
      });

      const htmlAttrs = await page.evaluate(() => ({
        lang: document.documentElement.lang,
        dir: document.documentElement.dir,
        mainCount: document.querySelectorAll("main").length,
        mainIdCount: document.querySelectorAll("#main").length,
        skipHref: document.querySelector("a.skip")?.getAttribute("href") ?? null,
      }));
      expect(htmlAttrs.lang).toBe("he");
      expect(htmlAttrs.dir).toBe("rtl");
      expect(htmlAttrs.mainCount).toBe(1);
      expect(htmlAttrs.mainIdCount).toBe(1);
      expect(htmlAttrs.skipHref).toBe("#main");

      const results = await new AxeBuilder({ page: page as never })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();

      const blocking = results.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
      expect(blocking, `Blocking axe violations on ${route}: ${JSON.stringify(blocking.map((v) => ({ id: v.id, targets: v.nodes.slice(0, 3).map((n) => n.target) })))}`).toEqual([]);
    });
  }

  for (const width of WIDTHS) {
    test(`zero horizontal overflow at ${width}px on / and /login`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      for (const route of ["/", "/login"]) {
        await page.goto(route, { waitUntil: "networkidle" });
      await page.evaluate(async () => {
        const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        const step = Math.max(240, Math.round(window.innerHeight * 0.75));
        for (let y = 0; y <= maxY; y += step) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 50));
        }
        window.scrollTo(0, maxY);
        await new Promise((r) => setTimeout(r, 450));
        window.scrollTo(0, 0);
        await document.fonts.ready;
        await Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined)));
      });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `Horizontal overflow at ${width}px on ${route}`).toBeLessThanOrEqual(1);
      }
    });
  }
});
