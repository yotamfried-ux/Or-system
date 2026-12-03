// Screenshot one route as a role under a review variant. Usage: node tests/tools/shot.mjs <role|anon> <path> <variant> <widths> <outPrefix> [--fold]
import { chromium } from "playwright"; import { readFileSync } from "node:fs";
const [, , role, path, v, widths, out, fold] = process.argv;
const cred = JSON.parse(readFileSync(".review-credentials.local.json", "utf8")); const base = process.env.BASE ?? "http://127.0.0.1:3100";
const b = await chromium.launch();
for (const w of widths.split(",").map(Number)) {
  const ctx = await b.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, locale: "he-IL", timezoneId: "Asia/Jerusalem" });
  await ctx.addCookies([{ name: "or_v", value: v, url: base }]);
  const p = await ctx.newPage();
  if (role !== "anon") { const a = cred.accounts[role]; await p.goto(base + "/login"); await p.fill("#email", a.email); await p.fill("#password", a.password); await p.click("form:has(#email) button[type=submit]"); await p.waitForURL(/\/(app|coach|onboarding)/); }
  await p.goto(base + path.replace(":noa", cred.relationships.noa)); await p.waitForLoadState("networkidle"); await p.evaluate(() => document.fonts.ready);
    await p.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); await Promise.all([...document.images].map((i) => i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))); await Promise.all([...document.images].map((i) => i.decode().catch(() => null))); }); await p.waitForTimeout(400);
  await p.screenshot({ path: `${out}-${w}.png`, fullPage: fold !== "--fold" });
  await ctx.close();
}
await b.close();
