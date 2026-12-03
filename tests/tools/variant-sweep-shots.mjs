// Screenshot every main route for one review variant (owner, trainee, anon). Usage: node tests/tools/variant-sweep-shots.mjs <variant> <outDir> [widths]
import { chromium } from "playwright"; import { mkdirSync, readFileSync } from "node:fs";
const [, , v, out, widthsArg = "390,1440"] = process.argv; mkdirSync(out, { recursive: true });
const cred = JSON.parse(readFileSync(".review-credentials.local.json", "utf8")); const base = process.env.BASE ?? "http://127.0.0.1:3100";
const routes = {
  anon: ["/", "/login", "/review"],
  owner: ["/coach", "/coach/clients", "/coach/clients/:noa", "/coach/calendar", "/coach/messages", "/coach/programs", "/coach/programs/exercises", "/coach/reports", "/coach/settings"],
  trainee_noa: ["/app", "/app/calendar", "/app/progress", "/app/messages", "/app/account"],
};
const b = await chromium.launch();
for (const w of widthsArg.split(",").map(Number)) for (const [role, paths] of Object.entries(routes)) {
  const ctx = await b.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, locale: "he-IL", timezoneId: "Asia/Jerusalem" });
  await ctx.addCookies([{ name: "or_v", value: v, url: base }]); const p = await ctx.newPage();
  if (role !== "anon") { const a = cred.accounts[role]; await p.goto(base + "/login"); await p.fill("#email", a.email); await p.fill("#password", a.password); await p.click("form:has(#email) button[type=submit]"); await p.waitForURL(/\/(app|coach|onboarding)/); }
  for (const path of paths) {
    await p.goto(base + path.replace(":noa", cred.relationships.noa)); await p.waitForLoadState("networkidle"); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
    const name = (role + path).replace(/[/:]+/g, "_");
    await p.screenshot({ path: `${out}/${name}-${w}.png`, fullPage: true });
  }
  await ctx.close();
}
await b.close();
