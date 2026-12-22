// Public-release regression scan: no development/review indicators may be rendered or reachable.
// Run against a build started WITHOUT REVIEW_DEPLOYMENT. Needs .review-credentials.local.json (synthetic) for signed-in routes.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { launchBrowser } from "./shared.mjs";

const base = process.env.REVIEW_BASE_URL || "http://127.0.0.1:3100";
const FORBIDDEN = [/תמונה זמנית/, /תמונות זמניות/, /אתר זמני/, /גרסת בדיקה/, /סביבת בדיקה/, /גרסת פיתוח/, /(^|[^א-ת])[בלכמוה]?דמו([^א-ת]|$)/, /אב[ -]?טיפוס/, /גרסת סקירה/, /גרסת דף/,
  /\btemporary image\b/i, /\bplaceholder\b/i, /\bdemo\b/i, /\bprototype\b/i, /\bpreview\b/i, /\breview (environment|bar)\b/i, /\btest mode\b/i, /\bdebug\b/i, /\blorem\b/i, /NOT IMPLEMENTED/, /סרגל גרסת/, /נתונים מומצאים/];
const FORBIDDEN_SELECTORS = [".review-bar", "[data-not-built]", ".tmp-label", "[data-review]", "nextjs-portal"];
const MUST_404 = ["/review", "/review/shots", "/review/map", "/review/shot/visitor-landing-390.jpg", "/llms.txt", "/review-shots/manifest.json", "/temp-imagery/barbell.jpg", "/api/review/switch", "/or/img/README.md",
  // Dec 12 source package: originals stay in docs/, never in a public route.
  "/docs/specification/client-source/landing-2026-12-12/README.md", "/originals/SHA256SUMS.txt", "/or/originals/SHA256SUMS.txt", "/landing-update-original.docx", "/or/06-barbell-squat.webp", "/or/lp/06-barbell-squat.webp"];
const creds = JSON.parse(readFileSync(".review-credentials.local.json", "utf8")).accounts;
const failures = []; const routes = new Set(); const shots = process.env.VERIFY_OUT_DIR ? `${process.env.VERIFY_OUT_DIR}/indicator-scan` : null;
if (shots) mkdirSync(shots, { recursive: true });

async function scan(page, url, label) {
  const res = await page.goto(url, { waitUntil: "networkidle" }).catch((e) => ({ status: () => 0, err: e }));
  if (res.status() >= 500 || res.status() === 0) { failures.push(`${label} ${url}: HTTP ${res.status()}`); return []; }
  await page.waitForTimeout(150);
  const { text, html, sel } = await page.evaluate((s) => ({ text: document.body.innerText, html: (() => { const copy = document.documentElement.cloneNode(true); copy.querySelectorAll("script").forEach((e) => e.remove()); return copy.outerHTML; })(), sel: s.filter((q) => document.querySelector(q)) }), FORBIDDEN_SELECTORS);
  const meta = await page.evaluate(() => [document.title, ...[...document.querySelectorAll("meta[content],img[alt],[aria-label],[title],[placeholder]")].map((e) => e.getAttribute("content") ?? e.getAttribute("alt") ?? e.getAttribute("aria-label") ?? e.getAttribute("title") ?? e.getAttribute("placeholder"))].join("\n"));
  for (const re of FORBIDDEN) if (re.test(text) || re.test(meta)) failures.push(`${label} ${new URL(page.url()).pathname}: forbidden text ${re}`);
  if (/_next\/static\/[^"]*review-bar/.test(html)) failures.push(`${label} ${url}: review bar bundle referenced`);
  for (const q of sel) failures.push(`${label} ${url}: forbidden element ${q}`);
  routes.add(`${label} ${new URL(page.url()).pathname}`);
  if (shots) await page.screenshot({ path: `${shots}/${label}-${new URL(page.url()).pathname.replace(/\W+/g, "_") || "root"}.png`, fullPage: true });
  return page.evaluate(() => [...document.querySelectorAll("a[href^='/']")].map((a) => a.getAttribute("href").split("#")[0]).filter((h) => h && !/signout|\.(jpg|png|webp)$|^\/api\//.test(h)));
}

const browser = await launchBrowser();
try {
  for (const p of MUST_404) {
    const r = await fetch(base + p, { redirect: "manual" });
    if (r.status !== 404) failures.push(`reachable (HTTP ${r.status}) but must be 404: ${p}`);
  }
  const robots = await (await fetch(base + "/robots.txt")).text();
  if (/review/i.test(robots) && /allow:\s*\/\s*$/im.test(robots) && !/disallow/i.test(robots)) failures.push("robots.txt allows review crawling");
  for (const [label, who, start] of [["visitor", null, ["/", "/online", "/login", "/privacy", "/terms", "/accessibility", "/reset", "/join", "/nonexistent-page"]], ["coach", "owner", ["/coach"]], ["trainee", "trainee_noa", ["/app"]], ["onboarding", "trainee_new", ["/onboarding", "/app"]]]) {
    for (const width of [390, 1440]) {
      const ctx = await browser.newContext({ locale: "he-IL", viewport: { width, height: 900 } }); const page = await ctx.newPage();
      if (who) {
        await page.goto(base + "/login", { waitUntil: "networkidle" });
        await page.getByLabel("אימייל").fill(creds[who].email); await page.getByLabel("סיסמה").fill(creds[who].password);
        await page.getByRole("button", { name: "כניסה" }).click(); await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 }).catch(() => failures.push(`${label}: login failed`));
      }
      const seen = new Set(); const queue = [...start];
      while (queue.length && seen.size < 60) {
        const u = queue.shift(); if (seen.has(u)) continue; seen.add(u);
        for (const h of await scan(page, base + u, `${label}@${width}`)) if (!seen.has(h) && (!who || h.startsWith(label === "coach" ? "/coach" : "/app") || h === "/onboarding")) queue.push(h);
      }
      await ctx.close();
    }
  }
} finally { await browser.close(); }
if (shots) writeFileSync(`${shots}/routes.json`, JSON.stringify([...routes], null, 1));
console.log(`Scanned ${routes.size} route/viewport combinations.`);
if (failures.length) { console.error([...new Set(failures)].join("\n")); process.exit(1); }
console.log("PASS: no development indicators found.");
