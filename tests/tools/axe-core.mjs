// axe-core (wcag2a/aa, 21aa, 22aa) on the core screens with real sessions.
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const [, , out = "docs/frontend/evidence/axe.json", base = "http://127.0.0.1:3100"] = process.argv;
const cred = JSON.parse(readFileSync(".review-credentials.local.json", "utf8")).accounts;
const b = await chromium.launch(); const res = [];
async function scan(acc, paths, w) {
  const ctx = await b.newContext({ viewport: { width: w, height: 900 }, locale: "he-IL" }); const p = await ctx.newPage();
  if (acc) { await p.goto(base + "/login"); await p.fill("#email", acc.email); await p.fill("#password", acc.password); await p.click("form:has(#email) button[type=submit]"); await p.waitForURL(/\/(app|coach)/); }
  for (let path of paths) {
    if (path === "PROGRAM") { await p.goto(base + "/coach/programs"); const hs = await p.locator("a[href^='/coach/programs/']").evaluateAll((as) => as.map((a) => a.getAttribute("href"))); path = hs.find((h) => /^\/coach\/programs\/[0-9a-f-]{36}$/.test(h)); }
    if (path === "WORKOUT") { await p.goto(base + "/app"); const s = p.getByRole("button", { name: /התחלת אימון|חזרה לאימון/ }); if (await s.count()) { await s.click(); await p.waitForURL(/\/app\/workout\//); } path = new URL(p.url()).pathname; }
    const rel = JSON.parse(readFileSync(".review-credentials.local.json", "utf8")).relationships;
    if (path.startsWith("PROFILE")) path = path.replace("PROFILE", `/coach/clients/${rel.noa}`);
    if (path === "THREAD") path = `/coach/messages/${rel.noa}`;
    if (path === "CHECKIN") { await p.goto(base + "/app"); const h = await p.locator("a[href^='/app/checkin/']").first().getAttribute("href").catch(() => null); path = h ?? "/app"; }
    await p.goto(base + path); await p.waitForLoadState("networkidle");
    // Scroll-reveal content is invisible until a reader scrolls to it; scan what a reader actually sees.
    await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } window.scrollTo(0, 0); });
    await p.waitForTimeout(900);
    const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude("nextjs-portal").analyze();
    res.push({ path, width: w, violations: r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: v.nodes[0]?.target?.join(" ") })) });
  }
  await ctx.close();
}
for (const w of [390, 1440]) {
  await scan(cred.owner, ["/coach", "/coach/clients", "/coach/programs", "/coach/programs/new", "PROGRAM", "PROFILE", "PROFILE?tab=training", "PROFILE?tab=tracking", "PROFILE?tab=membership", "/coach/messages", "THREAD", "/coach/calendar", "/coach/reports", "/coach/settings", "/coach/programs/exercises"], w);
  await scan(cred.trainee_noa, ["/app", "WORKOUT", "/app/messages", "/app/calendar", "/app/progress", "/app/account", "/app/account/privacy", "/app/account/health", "CHECKIN"], w);
  await scan(cred.trainee_new, ["/onboarding"], w);
  await scan(null, ["/", "/login", "/privacy", "/no-such-page"], w);
}
await b.close();
mkdirSync(out.split("/").slice(0, -1).join("/"), { recursive: true }); writeFileSync(out, JSON.stringify(res, null, 1));
for (const r of res) console.log(r.width, r.path, r.violations.length ? r.violations.map((v) => `${v.id}(${v.impact},${v.nodes}) ${v.sample}`).join(" | ") : "0 violations");
