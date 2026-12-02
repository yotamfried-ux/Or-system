// axe-core (wcag2a/aa, 21aa, 22aa) on the core screens with real sessions.
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const [, , out = "docs/frontend/evidence/axe.json", base = "http://127.0.0.1:3100"] = process.argv;
const cred = JSON.parse(readFileSync(".review-credentials.local.json", "utf8")).accounts;
const b = await chromium.launch(); const res = [];
async function scan(acc, paths, w) {
  const ctx = await b.newContext({ viewport: { width: w, height: 900 }, locale: "he-IL" }); const p = await ctx.newPage();
  if (acc) { await p.goto(base + "/login"); await p.fill("#email", acc.email); await p.fill("#password", acc.password); await p.click("button[type=submit]"); await p.waitForURL(/\/(app|coach)/); }
  for (const path of paths) {
    await p.goto(base + path); await p.waitForLoadState("networkidle");
    const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude("nextjs-portal").analyze();
    res.push({ path, width: w, violations: r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: v.nodes[0]?.target?.join(" ") })) });
  }
  await ctx.close();
}
for (const w of [390, 1440]) {
  await scan(cred.owner, ["/coach", "/coach/clients", "/coach/programs", "/coach/programs/new"], w);
  await scan(cred.trainee_noa, ["/app"], w);
  await scan(null, ["/", "/login", "/privacy"], w);
}
await b.close();
mkdirSync(out.split("/").slice(0, -1).join("/"), { recursive: true }); writeFileSync(out, JSON.stringify(res, null, 1));
for (const r of res) console.log(r.width, r.path, r.violations.length ? r.violations.map((v) => `${v.id}(${v.impact},${v.nodes}) ${v.sample}`).join(" | ") : "0 violations");
