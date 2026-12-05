// Smoke test for a REVIEW deployment (local prod build or the Vercel preview). Usage: node tests/tools/review-deploy-check.mjs <baseUrl>
// Checks: review page, one-click demo logins land on real data screens, one single design (no variant switcher), core routes render.
import { chromium } from "playwright";
const base = (process.argv[2] ?? "http://127.0.0.1:3200").replace(/\/$/, "");
const b = await chromium.launch(); const results = []; const ok = (name, pass, info = "") => { results.push({ name, pass, info }); console.log(pass ? "PASS" : "FAIL", name, info); };
try {
  for (const w of [390, 1440]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 }, locale: "he-IL", timezoneId: "Asia/Jerusalem" }); const p = await ctx.newPage();
    const errs = []; p.on("pageerror", (e) => errs.push(e.message));
    let r = await p.goto(base + "/"); ok(`[${w}] landing 200`, r.status() === 200, String(r.status()));
    // Review deployment is open to AI/testing tools (synthetic data): no noindex header or meta, robots.txt allows Google-Extended.
    ok(`[${w}] landing open to AI tools`, !r.headers()["x-robots-tag"] && (await p.locator('meta[name="robots"]').count()) === 0);
    const robots = await (await p.request.get(base + "/robots.txt")).text(); ok(`[${w}] robots.txt allows Google-Extended`, /User-Agent: Google-Extended[\s\S]*?Allow: \//.test(robots) && !/Disallow/.test(robots));
    // One design only: no design attribute, no switcher route, no design group in the demo bar.
    ok(`[${w}] single design (no data-v)`, (await p.getAttribute("html", "data-v")) === null);
    ok(`[${w}] variant switcher removed`, (await p.request.get(base + "/review/variant?v=a&next=/", { maxRedirects: 0 })).status() === 404);
    ok(`[${w}] demo bar has no design group`, (await p.locator('.review-bar [aria-label="עיצוב"]').count()) === 0);
    r = await p.goto(base + "/review"); ok(`[${w}] review page`, r.status() === 200 && (await p.locator("h1").innerText()).includes("גרסת בדיקה"));
    await p.getByRole("button", { name: /כמאמנת/ }).click(); await p.waitForURL(/\/coach/, { timeout: 30000 });
    ok(`[${w}] coach demo login`, (await p.locator("h1").first().innerText()).includes("בוקר טוב"));
    ok(`[${w}] coach today: week matrix`, (await p.locator("#week .wm").count()) === 1);
    for (const path of ["/coach/clients", "/coach/calendar", "/coach/messages", "/coach/programs", "/coach/reports", "/coach/settings"]) { const rr = await p.goto(base + path); ok(`[${w}] ${path}`, rr.status() === 200 && (await p.getByText(/משהו השתבש|לא הצלחנו לטעון/).count()) === 0); }
    await p.goto(base + "/review"); await p.getByRole("button", { name: /כמתאמנת \(נועה\)/ }).click(); await p.waitForURL(/\/app/, { timeout: 30000 });
    ok(`[${w}] trainee demo login`, (await p.locator("body").innerText()).includes("נועה"));
    ok(`[${w}] trainee today: weekly ring`, (await p.locator(".wdial").count()) === 1);
    for (const path of ["/app/calendar", "/app/progress", "/app/messages", "/app/account"]) { const rr = await p.goto(base + path); ok(`[${w}] ${path}`, rr.status() === 200 && (await p.getByText(/משהו השתבש|לא הצלחנו לטעון/).count()) === 0); }
    await p.goto(base + "/review"); await p.getByRole("button", { name: /כמתאמנת חדשה/ }).click(); await p.waitForURL(/\/onboarding/, { timeout: 30000 });
    ok(`[${w}] newbie demo → onboarding`, (await p.locator("h1").innerText()).includes("נעים להכיר"));
    ok(`[${w}] no JS errors`, errs.length === 0, errs.join("; ").slice(0, 200));
    await ctx.close();
  }
} catch (e) { ok("run", false, String(e).slice(0, 300)); }
await b.close();
const failed = results.filter((r) => !r.pass).length; console.log(`\n${results.length - failed}/${results.length} passed`); if (failed) process.exitCode = 1;
