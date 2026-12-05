// Screenshot gallery for AI/testing tools: every review screen, in every design, via the cookie-less ?v=&as= links.
// Writes public/review-shots/<v>/<role>-<screen>-<width>.jpg and public/review-shots/manifest.json.
// Usage: BASE=https://or-review.vercel.app node tests/tools/ai-shots.mjs   (synthetic review data only)
import { chromium } from "playwright"; import { mkdirSync, writeFileSync, rmSync } from "node:fs"; import { execSync } from "node:child_process";
import { reviewDesigns, reviewScreens, reviewLink } from "../../src/lib/review-screens.ts";
const base = process.env.BASE ?? "http://127.0.0.1:3100"; const out = "public/review-shots";
rmSync(out, { recursive: true, force: true });
const b = await chromium.launch(); const shots = [];
const shoot = async (v, g, s, w) => {
  const ctx = await b.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, locale: "he-IL", timezoneId: "Asia/Jerusalem" });
  const p = await ctx.newPage(); await p.goto(base + reviewLink(s.path, v, g.as)); await p.waitForLoadState("networkidle");
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(400);
  const file = `${v}/${g.as}-${s.slug}-${w}.jpg`; mkdirSync(`${out}/${v}`, { recursive: true });
  await p.screenshot({ path: `${out}/${file}`, fullPage: true, type: "jpeg", quality: 62 });
  let next = null; if (s.discover) next = await p.locator(`a[href^="${s.discover}"]`).first().getAttribute("href").catch(() => null);
  await ctx.close(); shots.push({ v, as: g.as, role: g.en, screen: s.en, he: s.he, path: s.path.replace(/[0-9a-f-]{36}/, ":id"), width: w, file: `/review-shots/${file}` });
  return next;
};
for (const [v] of reviewDesigns) for (const g of reviewScreens) for (const s0 of g.items) {
  const s = g.as === "coach" && s0.slug === "clients" ? { ...s0, discover: "/coach/clients/" } : s0;
  for (const w of g.widths) {
    const next = await shoot(v, g, s, w);
    if (next && w === g.widths[0]) await shoot(v, g, { path: next.split("?")[0], he: "כרטיס לקוחה", en: "Client profile", slug: "client" }, w);
  }
}
await b.close();
const commit = execSync("git rev-parse --short HEAD").toString().trim();
writeFileSync(`${out}/manifest.json`, JSON.stringify({ capturedAt: new Date().toISOString(), base, commit, note: "Synthetic review data only", shots }, null, 1));
console.log("shots", shots.length);
