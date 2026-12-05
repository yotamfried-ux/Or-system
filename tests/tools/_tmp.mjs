import { chromium } from "playwright";
const b = await chromium.launch();
for (const w of [1440, 390]) { const p = await (await b.newContext({ viewport: { width: w, height: 900 }, locale: "he-IL" })).newPage();
await p.goto("http://127.0.0.1:3100/"); await p.waitForLoadState("networkidle");
for (let y = 0; y < 9000; y += 500) { await p.evaluate((y) => scrollTo(0, y), y); await p.waitForTimeout(120); } await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(500);
console.log(w, await p.evaluate(() => document.documentElement.scrollWidth));
await p.screenshot({ path: `/tmp/claude-0/lp-${w}.jpg`, fullPage: true, type: "jpeg", quality: 55 }); }
await b.close();
