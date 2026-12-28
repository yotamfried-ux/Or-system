// TEMPORARY: find what makes the Linux WebKit build die on the landing page. Removed before merging.
import { webkit, devices } from "playwright";
const W = ".v5-armed [data-v5-reveal] h2 .v5-w", IN = ".v5-armed [data-v5-reveal].v5-is-in";
const shadow = `${W}{filter:none!important;-webkit-text-fill-color:transparent;text-shadow:0 0 14px currentColor;transition:opacity .7s,-webkit-text-fill-color .8s,text-shadow .8s,transform .8s;transition-delay:calc(140ms + var(--i,0)*60ms)}${IN} h2 .v5-w{-webkit-text-fill-color:currentColor;text-shadow:0 0 0 transparent}`;
const enter = `@keyframes zz{from{filter:blur(7px)}}${W}{filter:none!important;transition:opacity .7s,transform .8s;transition-delay:calc(140ms + var(--i,0)*60ms)}${IN} h2 .v5-w{filter:none;animation:zz .8s calc(140ms + var(--i,0)*60ms) backwards}`.replace("filter:none!important", "filter:none");
const heading = `${W}{filter:none!important}.v5-armed [data-v5-reveal] h2{filter:blur(7px);transition:filter .9s .14s}${IN} h2{filter:none}`;
const cards = `${IN} .v5-stagger:not(.v5-svc-grid) > *{animation:v5-pop .95s backwards,v5-fade-plain .6s backwards;animation-delay:calc(200ms + var(--si,0)*90ms)}`;
const CSS = { baseline: "", shadow, enter, heading, cards, "shadow-cards": shadow + cards, "enter-cards": enter + cards };
const variant = process.env.VARIANT;
const tally = {};
for (let i = 0; i < 30; i++) {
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
