// Functional completeness gate (H1): every in-app link reachable from the core screens, per role,
// must lead to a built screen. Counts targets that render the NotBuilt placeholder ([data-not-built])
// or answer >= 400. Usage: node tests/tools/completeness.mjs [out.json] [base]
import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";
const [, , out = "docs/frontend/evidence/completeness.json", base = "http://127.0.0.1:3100"] = process.argv;
const cred = JSON.parse(readFileSync(".review-credentials.local.json", "utf8")).accounts;
const roles = [
  ["owner", cred.owner, ["/coach", "/coach/clients", "/coach/programs"]],
  ["trainee", cred.trainee_noa, ["/app"]],
  ["visitor", null, ["/"]],
];
const b = await chromium.launch(); const report = [];
for (const [role, acc, starts] of roles) {
  for (const w of [390, 1440]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 }, locale: "he-IL", timezoneId: "Asia/Jerusalem" }); if (process.env.OR_V) await ctx.addCookies([{ name: "or_v", value: process.env.OR_V, url: "http://127.0.0.1:3100" }]); const p = await ctx.newPage();
    if (acc) { await p.goto(base + "/login"); await p.fill("#email", acc.email); await p.fill("#password", acc.password); await p.click("form:has(#email) button[type=submit]"); await p.waitForURL(/\/(app|coach)/); }
    const targets = new Map();
    for (const s of starts) {
      await p.goto(base + s); await p.waitForLoadState("networkidle");
      for (const h of await p.$$eval("a[href^='/']", (as) => as.map((a) => a.getAttribute("href")))) { const k = h.split("#")[0]; if (k && !k.startsWith("/auth/signout")) targets.set(k, s); }
    }
    for (const [t, from] of targets) {
      const r = await p.goto(base + t); await p.waitForLoadState("networkidle").catch(() => {});
      const nb = await p.locator("[data-not-built]").count();
      const status = r?.status() ?? 0;
      if (nb || status >= 400) report.push({ role, width: w, target: t, from, status, notBuilt: nb > 0 });
    }
    await ctx.close();
  }
}
await b.close();
const route = (t) => t.split("?")[0].replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ":id");
const uniq = [...new Set(report.map((r) => `${r.role} ${route(r.target)}`))];
writeFileSync(out, JSON.stringify({ measuredAt: new Date().toISOString(), unbuiltTargets: uniq.length, list: uniq, raw: report }, null, 1));
console.log("unbuilt targets:", uniq.length); for (const u of uniq) console.log(" ", u);
if (uniq.length) process.exitCode = 1;
