// TEMPORARY: find what makes the Linux WebKit build die on the landing page. Removed before merging.
import { webkit, devices } from "playwright";
const CSS = {
  baseline: "", "no-blur": "*,*::before,*::after{filter:none!important}",
  "no-backdrop": "*,*::before,*::after{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}",
  "no-all-filters": "*,*::before,*::after{filter:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}",
  "no-orbs": "[class*=orb]{animation:none!important}",
  "no-words": ".v5-w{animation:none!important;transition:none!important}",
  "no-will-change": "*,*::before,*::after{will-change:auto!important}",
};
const variant = process.env.VARIANT;
const tally = {};
for (let i = 0; i < 20; i++) {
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
      await page.locator("[data-card=private] .v5-svc-face--front .v5-svc-more").click({ timeout: 6000 });
      await page.waitForTimeout(700);
      await page.locator("[data-card=private] .v5-svc-face--back .v5-svc-back").click({ timeout: 6000 });
      await page.waitForTimeout(700);
    }
    at = "head"; await page.locator(".v5-svc-head h2").scrollIntoViewIfNeeded({ timeout: 6000 });
    at = "about"; await page.locator("#sec-about").scrollIntoViewIfNeeded({ timeout: 6000 }); await page.waitForTimeout(1500);
    let n = 0;
    for (const step of await page.locator(".v5-tl-step").all()) { at = `step${n++}`; await step.scrollIntoViewIfNeeded({ timeout: 6000 }); await page.waitForTimeout(300); }
    at = "end"; await page.evaluate(() => scrollTo(0, document.body.scrollHeight)); await page.waitForTimeout(1500);
    at = "ok";
  } catch (e) {
    const alive = await Promise.race([page.evaluate(() => new Promise((r) => { let n = 0; const t = setInterval(() => {}, 50); const f = () => { n++; requestAnimationFrame(f); }; f(); setTimeout(() => { clearInterval(t); r(n); }, 1500); })), new Promise((r) => setTimeout(() => r("no answer"), 4000))]).catch(() => "closed");
    at += ` frames:${alive}`; at += ` ${died || String(e.message).split("\n")[0].slice(0, 80)}`; }
  console.log(variant, i, at, `${((Date.now() - t0) / 1000).toFixed(1)}s`);
  tally[at] = (tally[at] ?? 0) + 1;
  await browser.close().catch(() => {});
}
console.log("TALLY", variant, JSON.stringify(tally));
