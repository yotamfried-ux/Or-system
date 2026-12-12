// Cross-screen design consistency: computed styles per route compared against Or's design tokens.
// Needs a running public-mode build and .review-credentials.local.json (synthetic).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { launchBrowser } from "./shared.mjs";

const base = process.env.REVIEW_BASE_URL || "http://127.0.0.1:3100";
const creds = JSON.parse(readFileSync(".review-credentials.local.json", "utf8")).accounts;
const PALETTE = new Set(["#f5f5f5", "#222222", "#dce8f8", "#d8e95e", "#1a1a1a", "#ffffff", "#000000"]);
const hex = (c) => { const m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/); if (!m) return null; if (m[4] !== undefined && +m[4] < 0.05) return null; return "#" + [1, 2, 3].map((i) => (+m[i]).toString(16).padStart(2, "0")).join(""); };
const ROUTES = {
  visitor: ["/", "/login", "/reset", "/privacy", "/terms", "/accessibility"],
  coach: ["/coach", "/coach/clients", "/coach/programs", "/coach/calendar", "/coach/messages", "/coach/reports", "/coach/settings", "/coach/more"],
  trainee_noa: ["/app", "/app/progress", "/app/calendar", "/app/messages", "/app/account", "/app/account/privacy", "/app/account/health"],
  trainee_new: ["/onboarding"],
};
const rows = []; const browser = await launchBrowser();
for (const [who, paths] of Object.entries(ROUTES)) {
  const ctx = await browser.newContext({ locale: "he-IL", viewport: { width: 1440, height: 900 } }); const page = await ctx.newPage();
  if (who !== "visitor") {
    const a = creds[who === "coach" ? "owner" : who];
    await page.goto(base + "/login", { waitUntil: "networkidle" }); await page.getByLabel("אימייל").fill(a.email); await page.getByLabel("סיסמה").fill(a.password);
    await page.getByRole("button", { name: "כניסה" }).click(); await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  }
  for (const path of paths) {
    await page.goto(base + path, { waitUntil: "networkidle" });
    const r = await page.evaluate(() => {
      const cs = (e) => e && getComputedStyle(e);
      const h1 = document.querySelector("h1"), btn = document.querySelector(".btn--primary, button.btn"), card = document.querySelector(".panel, .card, section[class]");
      const colors = new Set(); const fonts = new Set();
      for (const e of document.querySelectorAll("body *")) { const s = getComputedStyle(e); if (!e.offsetParent && s.position !== "fixed") continue; if (e.textContent.trim() || s.backgroundImage === "none") { colors.add(s.color); colors.add(s.backgroundColor); colors.add(s.borderTopColor); } fonts.add(s.fontFamily.split(",")[0].replace(/["']/g, "").trim()); }
      return { dir: document.documentElement.dir, lang: document.documentElement.lang, bg: cs(document.body).backgroundColor, bodyFont: cs(document.body).fontFamily.split(",")[0], fonts: [...fonts], h1: h1 && { size: cs(h1).fontSize, weight: cs(h1).fontWeight }, btn: btn && { radius: cs(btn).borderRadius, h: Math.round(btn.getBoundingClientRect().height) }, card: card && { radius: cs(card).borderRadius }, colors: [...colors], overflow: document.documentElement.scrollWidth > innerWidth };
    });
    rows.push({ who, path, ...r });
  }
  await ctx.close();
}
await browser.close();
const issues = [];
for (const r of rows) {
  if (r.dir !== "rtl" || r.lang !== "he") issues.push(`${r.path}: dir/lang ${r.dir}/${r.lang}`);
  if (r.overflow) issues.push(`${r.path}: horizontal overflow`);
  const off = [...new Set(r.colors.map(hex).filter((h) => h && !PALETTE.has(h)))];
  r.offPalette = off;
  const badFonts = r.fonts.filter((f) => !/heebo|inter|^__|noto|monospace|system-ui|sans-serif/i.test(f)); if (badFonts.length) issues.push(`${r.path}: fonts ${badFonts}`);
}
mkdirSync(process.env.VERIFY_OUT_DIR || ".", { recursive: true });
writeFileSync((process.env.VERIFY_OUT_DIR || ".") + "/consistency.json", JSON.stringify(rows, null, 1));
const uniq = (f) => [...new Set(rows.map(f).filter(Boolean))];
console.log("routes:", rows.length);
console.log("body fonts:", uniq((r) => r.bodyFont)); console.log("backgrounds:", uniq((r) => r.bg));
console.log("h1:", uniq((r) => r.h1 && `${r.h1.size}/${r.h1.weight}`)); console.log("primary button radius/height:", uniq((r) => r.btn && `${r.btn.radius}/${r.btn.h}`)); console.log("card radius:", uniq((r) => r.card && r.card.radius));
for (const r of rows) if (r.offPalette.length) console.log("off-palette", r.path, r.offPalette.join(" "));
if (issues.length) { console.error(issues.join("\n")); process.exitCode = 1; }
