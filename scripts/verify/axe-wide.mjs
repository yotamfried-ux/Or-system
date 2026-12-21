// Wide axe-core audit (WCAG 2.0–2.2 A/AA rules) across visitor, coach, trainee and new-trainee routes at 390 and 1440,
// plus interactive states (open menus/dialogs, validation errors, welcome + walkthrough, workout finish dialog).
// Local synthetic stack only (REVIEW_BASE_URL on loopback, seeded by `npm run review:seed`).
// Automated rules are not a legal accessibility determination; manual checks are listed in the report.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import * as axePkg from "@axe-core/playwright";
import { chromium, expect } from "@playwright/test";
import { measureContrast } from "../../tests/accessibility/contrast.ts";
import { authorizeScreen } from "./screen.mjs";

const AxeBuilder = axePkg.AxeBuilder ?? axePkg.default?.AxeBuilder ?? axePkg.default;
const base = process.env.REVIEW_BASE_URL || "http://127.0.0.1:3100";
const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const out = process.env.VERIFY_OUT_DIR || "verify-evidence";
const creds = JSON.parse(readFileSync(".review-credentials.local.json", "utf8")).accounts;

const routes = {
  visitor: ["/", "/online", "/login", "/reset", "/join", "/privacy", "/terms", "/accessibility", "/nonexistent-page"],
  coach: ["/coach", "/coach/clients", "/coach/programs", "/coach/programs/exercises", "/coach/calendar", "/coach/messages", "/coach/reports", "/coach/settings", "/coach/account", "/coach/more"],
  trainee: ["/app", "/app/progress", "/app/calendar", "/app/messages", "/app/account", "/app/account/privacy"],
  newbie: ["/onboarding"],
};

// Interactive states: [role, path, label, action]
const states = [
  ["visitor", "/", "mobile menu open", async (p) => { if ((p.viewportSize()?.width ?? 0) < 768) await p.locator(".v5-lp-menu summary").click(); }],
  ["visitor", "/", "plan comparison dialog", async (p) => { await p.locator("button.v5-svc-compare-link").click(); await p.getByRole("dialog").waitFor(); }],
  ["visitor", "/", "faq item open", async (p) => { await p.locator(".v5-lp-faq2 details").first().locator("summary").click(); }],
  ["visitor", "/", "PRIVATE + SHARED cards turned over", async (p) => { for (const c of ["private", "shared"]) await p.locator(`[data-card=${c}] .v5-svc-more`).click(); await p.waitForTimeout(700); }],
  ["visitor", "/", "questionnaire answered", async (p) => {
    const q = p.locator("#sec-questionnaire");
    for (const [i, name] of ["להתחזק", "קצת ניסיון", "3", /בבית או במכון/].entries()) {
      const toggle = q.locator(".v5-lp-quiz__toggle").nth(i);
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      const choice = q.locator(".v5-lp-quiz__panel").nth(i).getByRole("radio", { name, exact: typeof name === "string" });
      await choice.check();
      await expect(choice).toBeChecked();
    }
    await expect(q.locator(".v5-lp-quiz__result")).toContainText("ליווי אונליין");
  }],
  ["visitor", "/", "lead form validation error", async (p) => { await p.getByRole("button", { name: "שליחת פנייה" }).click(); await p.waitForTimeout(400); }],
  ["visitor", "/login", "login error", async (p) => { await p.locator("#email").fill("nobody@example.test"); await p.locator("#password").fill("wrong-password-1"); await p.getByRole("button", { name: "כניסה", exact: true }).click(); await p.getByRole("alert").first().waitFor(); }],
  ["coach", "/coach/account", "password change errors", async (p) => { const f = p.locator("#password form"); await f.getByLabel("סיסמה נוכחית", { exact: true }).fill("wrong-password-1"); await p.locator("#ac-new-password").fill("short"); await p.locator("#ac-new-confirm").fill("other"); await f.getByRole("button", { name: "עדכון הסיסמה" }).click(); await p.waitForTimeout(800); }],
  ["visitor", "/reset/update", "expired link page", async () => {}],
  ["coach", "/coach/clients", "invite dialog open", async (p) => { await p.getByRole("button", { name: /הזמנת מתאמנת/ }).first().click(); await p.getByRole("dialog").waitFor(); }],
  ["coach", "/coach/clients?f=all", "client profile tabs", async (p) => { await p.locator("a[href^='/coach/clients/']").first().click(); await p.waitForLoadState("networkidle"); }],
  ["coach", "/coach/programs", "program builder", async (p) => { await p.locator("a[href^='/coach/programs/']:not([href*=exercises])").first().click(); await p.waitForLoadState("networkidle"); }],
  ["trainee", "/app/account", "welcome message", async (p) => {
    await p.getByRole("button", { name: "הודעת הפתיחה" }).click();
    await expect(p.getByRole("button", { name: "הבנתי, נתחיל" })).toBeVisible();
  }],
  ["trainee", "/app/account", "walkthrough", async (p) => {
    await p.getByRole("button", { name: "סיור באפליקציה" }).click();
    await expect(p.getByText("1 מתוך 4")).toBeVisible();
  }],
  ["trainee", "/app", "workout + finish dialog", async (p) => {
    await p.getByRole("button", { name: /התחלת אימון|חזרה לאימון/ }).first().click();
    await p.waitForURL("**/app/workout/*");
    await p.getByRole("button", { name: "סיום אימון" }).click();
    await expect(p.getByRole("dialog")).toBeVisible();
  }],
];

async function audit(page, role, label, width) {
  // Reveal every scroll-revealed section first, so contrast is measured on the final, visible state.
  await page.evaluate(async () => { const y0 = scrollY; for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } scrollTo(0, y0); await new Promise((r) => setTimeout(r, 700));
    // Settle entrance/reveal animations to their end state (finite ones only), so a fade-in is never audited mid-way.
    for (const a of document.getAnimations()) { try { a.finish(); } catch { /* infinite */ } } });
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await expect(page.locator('html[dir="rtl"][lang="he"]')).toHaveCount(1);
  const r = await new AxeBuilder({ page }).withTags(tags).analyze();
  const pending = r.incomplete.find(rule => rule.id === "color-contrast")?.nodes ?? [];
  const targets = pending.map(n => n.target.length === 1 && typeof n.target[0] === "string" ? n.target[0] : null);
  // An opaque menu can overlap page text. Hiding both layers in the
  // same screenshot attributes menu pixels to the title below it.
  // Keep the other layer unchanged during each comparison.
  let pixels = null;
  if (targets.length) {
    const menu = await page.evaluate(list => list.map(selector => Boolean(selector &&
      document.querySelector(selector)?.closest(".v5-lp-menu[open]"))), targets);
    const layers = [...new Set(menu)];
    pixels = { measured: 0, behindModal: 0, unresolved: 0, failures: [] };
    for (const layer of layers) {
      const indices = menu.flatMap((inside, i) => inside === layer ? [i] : []);
      const sample = await measureContrast(page, indices.map(i => targets[i]));
      for (const key of ["measured", "behindModal", "unresolved"]) pixels[key] += sample[key];
      pixels.failures.push(...sample.failures.map(f => ({...f, index: indices[f.index]})));
    }
  }
  return { role, label, pixels, url: page.url().replace(base, ""), width, passes: r.passes.length, incomplete: r.incomplete.map((v) => v.id),
    violations: r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.slice(0, 4).map((n) => n.target.join(" ")) })) };
}

if(!/^http:\/\/127\.0\.0\.1:[0-9]+$/.test(base)) throw Error("Verification requires loopback");
const browser = await chromium.launch(process.env.TEST_CHROMIUM?{executablePath:process.env.TEST_CHROMIUM}:{});
const results = [];
try {
  for (const width of [390, 1440]) {
    for (const [role, paths] of Object.entries(routes)) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: "he-IL", timezoneId: "Asia/Jerusalem" });
      const page = await ctx.newPage();
      page.setDefaultTimeout(10000);
      await authorizeScreen(page, base, role);
      for (const path of paths) {
        try {
          const response = await page.goto(base + path, { waitUntil: "networkidle" });
          expect(response?.status()).toBe(path === "/nonexistent-page" ? 404 : 200);
          expect(new URL(page.url()).pathname).toBe(path);
          results.push(await audit(page, role, path, width));
        } catch (e) { results.push({ role, label: path, width, error: String(e.message || e).split("\n")[0] }); }
      }
      for (const [, path, label, act] of states.filter((s) => s[0] === role)) {
        if(label==="mobile menu open" && width>=768) continue;
        try { await page.goto(base + path, { waitUntil: "networkidle" }); await act(page); results.push(await audit(page, role, `${path} · ${label}`, width)); }
        catch (e) { results.push({ role, label: `${path} · ${label}`, width, error: String(e.message || e).split("\n")[0] }); }
      }
      await ctx.close();
    }
  }
} finally { await browser.close(); }
void creds;
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/axe-wide.json`, JSON.stringify(results, null, 2));
const bad = results.filter((r) => r.violations?.length || r.pixels?.failures.length);
const errors = results.filter((r) => r.error);
console.log(`axe-wide: ${results.length} audits, ${bad.length} with violations, ${errors.length} state errors.`);
for (const r of [...bad, ...errors]) console.log(r.width, r.role, r.label, r.error ?? JSON.stringify(r.violations));
if (bad.length || errors.length) process.exitCode = 1;
