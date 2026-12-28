// TEMPORARY: find what makes the Linux WebKit build die on the landing page. Removed before merging.
import { webkit, devices } from "playwright";
const CSS = {
  baseline: "", "no-pill-layer": ".v5-lp-pill{will-change:auto!important;-webkit-backface-visibility:visible!important;backface-visibility:visible!important}",
  "no-scrub": "main [data-v5-reveal].v5-scrub{scale:none!important;translate:none!important}",
  "no-timeline": ".v5-tl-step::after,.v5-tl-num{transition:none!important;animation:none!important;transform:none!important}",
  "no-animation": "*,*::before,*::after{animation:none!important;transition:none!important}",
  "no-flip": ".SKIP{}",
};
const variant = process.env.VARIANT;
const tally = {};
for (let i = 0; i < 12; i++) {
  const browser = await webkit.launch();
  const page = await (await browser.newContext({ ...devices["iPhone 15"], locale: "he-IL", timezoneId: "Asia/Jerusalem", reducedMotion: "no-preference" })).newPage();
  let at = "open", died = ""; page.on("crash", () => { died = "page-crash"; }); browser.on("disconnected", () => { died ||= "browser-gone"; });
  const t0 = Date.now();
  try {
    if (CSS[variant]) await page.addInitScript((css) => addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = css; document.head.append(s); }), CSS[variant]);
    await page.goto("http://127.0.0.1:3100/");
    await page.waitForTimeout(1500);
    if (variant !== "no-flip") for (let turn = 0; turn < 8; turn++) {
      at = `flip${turn}`;
      await page.locator("[data-card=private] .v5-svc-face--front .v5-svc-more").click({ timeout: 15000 });
      await page.waitForTimeout(700);
      await page.locator("[data-card=private] .v5-svc-face--back .v5-svc-back").click({ timeout: 15000 });
      await page.waitForTimeout(700);
    }
    at = "head"; await page.locator(".v5-svc-head h2").scrollIntoViewIfNeeded({ timeout: 15000 });
    at = "about"; await page.locator("#sec-about").scrollIntoViewIfNeeded({ timeout: 15000 }); await page.waitForTimeout(1500);
    let n = 0;
    for (const step of await page.locator(".v5-tl-step").all()) { at = `step${n++}`; await step.scrollIntoViewIfNeeded({ timeout: 15000 }); await page.waitForTimeout(300); }
    at = "end"; await page.evaluate(() => scrollTo(0, document.body.scrollHeight)); await page.waitForTimeout(1500);
    at = "ok";
  } catch (e) { at += ` ${died || String(e.message).split("\n")[0].slice(0, 80)}`; }
  console.log(variant, i, at, `${((Date.now() - t0) / 1000).toFixed(1)}s`);
  tally[at] = (tally[at] ?? 0) + 1;
  await browser.close().catch(() => {});
}
console.log("TALLY", variant, JSON.stringify(tally));
