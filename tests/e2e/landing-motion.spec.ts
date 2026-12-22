import { expect, test, type Page } from "@playwright/test";
import { sql } from "./fixtures";

// The landing with motion ON (the other landing spec runs reduced-motion). Runs on every project, including the
// WebKit iPhone profile, where 3D flips and entrance animations are most likely to break (Or's iPhone, 2026-12-21).
test.beforeEach(() => {
  test.skip(sql(`select count(*) from landing_state where live_version_id is not null`) === "0", "landing not published in this stack");
});
test.use({ contextOptions: { reducedMotion: "no-preference" } });

/** The element actually painted at the centre of `sel` (catches mirrored/hidden faces and overlays). */
const hitAtCentre = (s: string) => {
  const el = document.querySelector(s); if (!el) return "missing";
  el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
  const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return hit && el.contains(hit) ? "ok" : `covered by ${hit?.className || hit?.tagName}`;
};

async function motion(page: Page) {
  await page.goto("/");
  const title = page.locator("#txt-hero-title");
  await expect(title).toContainText("זה לא בגללך. מתחילים מהבסיס ובונים");
  await expect.poll(() => title.evaluate((e) => Number(getComputedStyle(e).opacity)), { timeout: 15_000 }).toBeGreaterThan(0.99);

  const card = page.locator("[data-card=private]");
  await card.scrollIntoViewIfNeeded();
  await card.locator(".v5-svc-face--front .v5-svc-more").click();
  await expect(card).toHaveClass(/v5-is-flipped/);
  const back = card.locator(".v5-svc-face--back");
  await expect(back).toHaveCSS("visibility", "visible");
  // After the turn the back face is what is painted and hit-testable, not the (mirrored) front.
  await expect.poll(() => page.evaluate(hitAtCentre, "[data-card=private] .v5-svc-face--back h4"), { timeout: 3_000 }).toBe("ok");
  await back.locator(".v5-svc-back").click();
  await expect(card).not.toHaveClass(/v5-is-flipped/);
  await expect.poll(() => page.evaluate(hitAtCentre, "[data-card=private] .v5-svc-face--front .v5-svc-more"), { timeout: 3_000 }).toBe("ok");

  // Section headings reveal fully once scrolled into view.
  await page.locator(".v5-svc-head h2").scrollIntoViewIfNeeded();
  await expect.poll(() => page.locator(".v5-svc-head h2 .v5-w").last().evaluate((e) => Number(getComputedStyle(e).opacity)), { timeout: 5_000 }).toBeGreaterThan(0.99);

  // The "10+" badge counts up and ends on exactly "10+"; every timeline step lands as it is read.
  await page.locator("#sec-about").scrollIntoViewIfNeeded();
  await expect(page.locator(".v5-lp-about2__badge bdi")).toHaveText("10+", { timeout: 5_000 });
  for (const step of await page.locator(".v5-tl-step").all()) {
    await step.scrollIntoViewIfNeeded();
    await expect(step).toHaveClass(/v5-is-lit/);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
}

test("motion on: hero settles visible, headline text stays contiguous, flip card shows its back face", async ({ page, playwright, browserName }) => {
  // The Linux WebKit build sometimes segfaults in its own compositor thread (libWPEWebKit, ThreadedCompositor),
  // which iOS does not use. Start again in a new browser only when the engine died. A failed check still fails.
  let current = page;
  for (let crashes = 0; ; crashes++) {
    try { return await motion(current); }
    catch (error) {
      if (browserName !== "webkit" || crashes === 2 || !/Target crashed|Target page, context or browser has been closed/.test(String(error))) throw error;
      test.slow();
      test.info().annotations.push({ type: "webkit-engine-crash", description: `attempt ${crashes + 1}` });
      const browser = await playwright.webkit.launch();
      current = await (await browser.newContext()).newPage();
      expect(current.viewportSize()).toEqual(page.viewportSize());
    }
  }
});
