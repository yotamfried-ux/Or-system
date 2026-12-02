// Blind-round capture: same data, same tool, same widths for every candidate. Usage: node tests/tools/blind-capture.mjs <outDir> <name=base[#variant]>...
import { chromium } from "playwright"; import { mkdirSync, readFileSync } from "node:fs";
const [, , out, ...cands] = process.argv; mkdirSync(out, { recursive: true });
const cred = JSON.parse(readFileSync(".review-credentials.local.json", "utf8")).accounts;
const surfaces = [["landing", null, "/"], ["trainee-today", cred.trainee_noa, "/app"], ["coach-today", cred.owner, "/coach"]];
const b = await chromium.launch();
for (const c of cands) {
  const [name, rest] = c.split("="); const [base, v] = rest.split("#");
  for (const w of [390, 1440]) for (const [s, acc, path] of surfaces) {
    const ctx = await b.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, locale: "he-IL", timezoneId: "Asia/Jerusalem", reducedMotion: "reduce" });
    if (v) await ctx.addCookies([{ name: "or_v", value: v, url: base }]);
    const p = await ctx.newPage();
    if (acc) { await p.goto(base + "/login"); await p.fill("#email", acc.email); await p.fill("#password", acc.password); await p.click("button[type=submit]"); await p.waitForURL(/\/(app|coach)/); }
    await p.goto(base + path); await p.waitForLoadState("networkidle"); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(600);
    // full-page stills put fixed bars mid-page; grow the viewport to the document so fixed chrome sits at its real bottom position
    const h = await p.evaluate(() => document.documentElement.scrollHeight); await p.setViewportSize({ width: w, height: Math.min(h, 12000) }); await p.waitForTimeout(300);
    await p.screenshot({ path: `${out}/${name}__${s}__${w}.png`, fullPage: true });
    await ctx.close();
  }
  console.log("captured", name);
}
await b.close();
