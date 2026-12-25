// Captures the six core screens for an iteration (real data, real sessions).
// Usage: node tests/tools/capture-core.mjs <outDir> [base] [widths]
import { chromium } from "playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const [, , out = "docs/frontend/evidence/iteration", base = "http://127.0.0.1:3100", widthsArg = "390,1440"] = process.argv;
const widths = widthsArg.split(",").map(Number);
const cred = JSON.parse(readFileSync(".review-credentials.local.json", "utf8")).accounts;
mkdirSync(out, { recursive: true });
const overflowProbe = () => {
  const w = document.documentElement.clientWidth; const bad = [];
  for (const e of document.querySelectorAll("body *")) {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const st = getComputedStyle(e); if (st.position === "fixed" || st.visibility === "hidden") continue;
    let a = e.parentElement, clipped = false;
    while (a) { const s = getComputedStyle(a); if (/auto|scroll|hidden|clip/.test(s.overflowX)) { const ar = a.getBoundingClientRect(); if (ar.right <= w + 1 && ar.left >= -1) { clipped = true; break; } } a = a.parentElement; }
    if (!clipped && (r.right > w + 1 || r.left < -1)) bad.push(e.tagName.toLowerCase() + "." + [...e.classList].join("."));
  }
  // value text cut off inside a field (e.g. "120" shown as "0"): page-level scroll cannot see this
  const clipped = [...document.querySelectorAll("input:not([type=hidden]):not([type=radio]):not([type=checkbox]), select")].filter((e) => e.getBoundingClientRect().width && e.scrollWidth > e.clientWidth + 1).map((e) => (e.id || e.className) + "=" + (e.value ?? ""));
  return { scroll: document.documentElement.scrollWidth - innerWidth, elements: bad.slice(0, 5), count: bad.length, clippedInputs: clipped.length, clippedSample: clipped.slice(0, 3) };
};
const results = [];
const b = await chromium.launch();
async function session(acc, w) {
  const ctx = await b.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, locale: "he-IL", timezoneId: "Asia/Jerusalem" });
  const p = await ctx.newPage();
  if (acc) { await p.goto(base + "/login"); await p.fill("#email", acc.email); await p.fill("#password", acc.password); await p.click("form:has(#email) button[type=submit]"); await p.waitForURL(/\/(app|coach)/, { timeout: 30000 }); }
  return { ctx, p };
}
async function shot(p, name, w) {
  await p.waitForLoadState("networkidle"); await p.waitForTimeout(500);
  const o = await p.evaluate(overflowProbe);
  await p.screenshot({ path: `${out}/${name}-${w}.png`, fullPage: true });
  results.push({ screen: name, width: w, overflow: o });
}
for (const w of widths) {
  { const { ctx, p } = await session(cred.owner, w);
    await p.goto(base + "/coach"); await shot(p, "1-coach-dashboard", w);
    await p.goto(base + "/coach/clients"); await shot(p, "2-clients", w);
    await p.goto(base + "/coach/programs"); const hrefs = await p.locator("a[href^='/coach/programs/']").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    const href = hrefs.find((h) => /^\/coach\/programs\/for\/[0-9a-f-]{36}$/.test(h)); if (!href) throw new Error("no program row to capture");
    await p.goto(base + href); await shot(p, "3-program-builder", w); await ctx.close(); }
  { const { ctx, p } = await session(cred.trainee_noa, w);
    await p.goto(base + "/app"); await shot(p, "4-trainee-home", w);
    const start = p.getByRole("button", { name: /התחלת אימון|חזרה לאימון/ });
    if (await start.count()) { await start.click(); await p.waitForURL(/\/app\/workout\//); }
    await shot(p, "5-active-workout", w); await ctx.close(); }
  { const { ctx, p } = await session(null, w); await p.goto(base + "/"); await shot(p, "6-landing", w); await ctx.close(); }
}
await b.close();
writeFileSync(`${out}/capture.json`, JSON.stringify(results, null, 1));
for (const r of results) console.log(r.screen, r.width, "overflow:", r.overflow.scroll, r.overflow.count, r.overflow.elements.join(" "), "clippedInputs:", r.overflow.clippedInputs, r.overflow.clippedSample.join(" "));
