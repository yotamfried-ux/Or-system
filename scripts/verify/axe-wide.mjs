// Wide axe-core audit (WCAG 2.0–2.2 A/AA rules) across visitor, coach, trainee and new-trainee routes at 390 and 1440,
// plus interactive states (open menus/dialogs, validation errors, welcome + walkthrough, workout finish dialog).
// Local synthetic stack only (REVIEW_BASE_URL on loopback, seeded by `npm run review:seed`).
// Automated rules are not a legal accessibility determination; manual checks are listed in the report.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import * as axePkg from "@axe-core/playwright";
import { chromium } from "@playwright/test";
import { authorizeScreen } from "./screen.mjs";

const AxeBuilder = axePkg.AxeBuilder ?? axePkg.default?.AxeBuilder ?? axePkg.default;
const base = process.env.REVIEW_BASE_URL || "http://127.0.0.1:3100";
const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const out = process.env.VERIFY_OUT_DIR || "verify-evidence";
const creds = JSON.parse(readFileSync(".review-credentials.local.json", "utf8")).accounts;

const routes = {
  visitor: ["/", "/login", "/reset", "/join", "/privacy", "/terms", "/accessibility", "/nonexistent-page"],
  coach: ["/coach", "/coach/clients", "/coach/programs", "/coach/programs/exercises", "/coach/calendar", "/coach/messages", "/coach/reports", "/coach/settings", "/coach/more"],
  trainee: ["/app", "/app/progress", "/app/calendar", "/app/messages", "/app/account", "/app/account/privacy"],
  newbie: ["/onboarding"],
};

// Interactive states: [role, path, label, action]
const states = [
  ["visitor", "/", "mobile menu open", async (p) => { if ((p.viewportSize()?.width ?? 0) < 768) await p.locator(".lp-menu summary").click(); }],
  ["visitor", "/", "faq + plan comparison open", async (p) => { await p.locator(".lp-faq details").first().locator("summary").click(); await p.locator("#plans details summary").click(); }],
  ["visitor", "/", "lead form validation error", async (p) => { await p.getByRole("button", { name: "שליחת פנייה" }).click(); await p.waitForTimeout(400); }],
  ["visitor", "/login", "login error", async (p) => { await p.locator("#email").fill("nobody@example.test"); await p.locator("#password").fill("wrong-password-1"); await p.getByRole("button", { name: "כניסה", exact: true }).click(); await p.getByRole("alert").first().waitFor(); }],
  ["coach", "/coach/clients", "invite dialog open", async (p) => { await p.getByRole("button", { name: /הזמנת מתאמנת/ }).first().click(); await p.getByRole("dialog").waitFor(); }],
  ["coach", "/coach/clients?f=all", "client profile tabs", async (p) => { await p.locator("a[href^='/coach/clients/']").first().click(); await p.waitForLoadState("networkidle"); }],
  ["coach", "/coach/programs", "program builder", async (p) => { await p.locator("a[href^='/coach/programs/']:not([href*=exercises])").first().click(); await p.waitForLoadState("networkidle"); }],
  ["trainee", "/app", "welcome / walkthrough", async () => {}],
  ["trainee", "/app/calendar", "workout + finish dialog", async (p) => { const b = p.getByRole("link", { name: /לאימון|פתיחה/ }).first(); if (await b.count()) { await b.click(); await p.waitForLoadState("networkidle"); const f = p.getByRole("button", { name: "סיום אימון" }); if (await f.count()) { await f.click(); await p.getByRole("dialog").waitFor(); } } }],
];

async function audit(page, role, label, width) {
  const r = await new AxeBuilder({ page }).withTags(tags).analyze();
  return { role, label, url: page.url().replace(base, ""), width, passes: r.passes.length, incomplete: r.incomplete.map((v) => v.id),
    violations: r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.slice(0, 4).map((n) => n.target.join(" ")) })) };
}

const browser = await chromium.launch();
const results = [];
try {
  for (const width of [390, 1440]) {
    for (const [role, paths] of Object.entries(routes)) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: "he-IL", timezoneId: "Asia/Jerusalem" });
      const page = await ctx.newPage();
      await authorizeScreen(page, base, role);
      for (const path of paths) { await page.goto(base + path, { waitUntil: "networkidle" }); results.push(await audit(page, role, path, width)); }
      for (const [r, path, label, act] of states.filter((s) => s[0] === role)) {
        await page.goto(base + path, { waitUntil: "networkidle" });
        try { await act(page); results.push(await audit(page, role, `${path} · ${label}`, width)); }
        catch (e) { results.push({ role, label: `${path} · ${label}`, width, error: String(e.message || e).split("\n")[0] }); }
      }
      await ctx.close();
    }
  }
} finally { await browser.close(); }
void creds;
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/axe-wide.json`, JSON.stringify(results, null, 2));
const bad = results.filter((r) => r.violations?.length);
const errors = results.filter((r) => r.error);
console.log(`axe-wide: ${results.length} audits, ${bad.length} with violations, ${errors.length} state errors.`);
for (const r of [...bad, ...errors]) console.log(r.width, r.role, r.label, r.error ?? JSON.stringify(r.violations));
if (bad.length) process.exitCode = 1;
