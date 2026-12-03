// Structural check before review: each variant must move the metrics its hypothesis targets.
// Usage: node tests/tools/variant-metrics.mjs <out.json> [variants]
import { chromium } from "playwright"; import { readFileSync, writeFileSync } from "node:fs"; import { createRequire } from "node:module";
const measure = createRequire(import.meta.url)("./visual-measure.cjs");
const [, , out = "docs/frontend/evidence/v1/variant-metrics.json", vs = "i2,b,c"] = process.argv;
const cred = JSON.parse(readFileSync(".review-credentials.local.json", "utf8")); const base = "http://127.0.0.1:3100";
const surfaces = [["landing", null, "/"], ["trainee-today", "trainee_noa", "/app"], ["coach-today", "owner", "/coach"]];
const b = await chromium.launch(); const rows = [];
for (const v of vs.split(",")) for (const w of [390, 1440]) for (const [name, role, path] of surfaces) {
  const ctx = await b.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, locale: "he-IL", timezoneId: "Asia/Jerusalem" });
  await ctx.addCookies([{ name: "or_v", value: v, url: base }]); const p = await ctx.newPage();
  if (role) { const a = cred.accounts[role]; await p.goto(base + "/login"); await p.fill("#email", a.email); await p.fill("#password", a.password); await p.click("form:has(#email) button[type=submit]"); await p.waitForURL(/\/(app|coach)/); }
  await p.goto(base + path); await p.waitForLoadState("networkidle"); await p.evaluate(() => document.fonts.ready);
  const m = await p.evaluate(`(${measure.toString()})()`);
  const bordered = m.surfaces.top.reduce((a, t) => a + (/border/.test(JSON.stringify(t)) && !/border:\s*0|none/.test(JSON.stringify(t)) ? 0 : 0), 0);
  rows.push({ v, w, surface: name, scaleRatio: m.type.scaleRatio, largestFold: m.firstViewport.largestElementShare, largestKind: m.firstViewport.largestElementKind, svgFull: m.imagery.svgIllustrationShareFull, svgFold: m.imagery.svgIllustrationShareFirstViewport, surfaces: m.surfaces.distinctTreatments, cardShare: m.cardGrid.shareFull, families: m.type.families, raw: m });
  await ctx.close();
}
await b.close();
writeFileSync(out, JSON.stringify(rows, null, 1));
console.log("variant w surface | scale largestFold(kind) svgFull surfaces cardShare");
for (const r of rows) console.log(r.v, r.w, r.surface.padEnd(14), "|", r.scaleRatio, r.largestFold, `(${r.largestKind})`, r.svgFull, r.surfaces, r.cardShare);
