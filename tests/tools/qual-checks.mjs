// Interaction evidence that static screenshots cannot show (writes raw JSON):
//  - fonts: are the self-hosted Hebrew faces loaded and used on H1/H2/body?
//  - keyboard: Tab order from page top — every stop has a visible focus indicator and an accessible name; no traps.
//  - reduced motion: with prefers-reduced-motion, no element keeps a running animation or a transition > 0.
// Usage: node tests/tools/qual-checks.mjs <out.json> [base]
import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";
const [, , out = "docs/frontend/evidence/qual.json", base = "http://127.0.0.1:3100"] = process.argv;
const cred = JSON.parse(readFileSync(".review-credentials.local.json", "utf8")).accounts;
const R = JSON.parse(readFileSync(".review-credentials.local.json", "utf8")).relationships;
const routes = [[cred.owner, `/coach/clients/${R.noa}`], [cred.owner, "/coach/calendar"], [cred.owner, `/coach/messages/${R.noa}`], [cred.owner, "/coach/reports"], [cred.trainee_noa, "/app/account"], [cred.trainee_noa, "/app/progress"], [cred.trainee_new, "/onboarding"], [cred.owner, "/coach"], [cred.owner, "/coach/clients"], [cred.owner, "PROGRAM"], [cred.trainee_noa, "/app"], [cred.trainee_noa, "WORKOUT"], [null, "/"]];
const b = await chromium.launch(); const results = [];
async function open(acc, path, opts = {}) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: "he-IL", timezoneId: "Asia/Jerusalem", ...opts }); if (process.env.OR_V) await ctx.addCookies([{ name: "or_v", value: process.env.OR_V, url: "http://127.0.0.1:3100" }]); const p = await ctx.newPage();
  if (acc) { await p.goto(base + "/login"); await p.fill("#email", acc.email); await p.fill("#password", acc.password); await p.click("form:has(#email) button[type=submit]"); await p.waitForURL(/\/(app|coach|onboarding)/); }
  if (path === "PROGRAM") { await p.goto(base + "/coach/programs"); const hs = await p.locator("a[href^='/coach/programs/']").evaluateAll((as) => as.map((a) => a.getAttribute("href"))); path = hs.find((h) => /^\/coach\/programs\/[0-9a-f-]{36}$/.test(h)); }
  if (path === "WORKOUT") { await p.goto(base + "/app"); const s = p.getByRole("button", { name: /התחלת אימון|חזרה לאימון/ }); if (await s.count()) { await s.click(); await p.waitForURL(/\/app\/workout\//); } path = new URL(p.url()).pathname; }
  else await p.goto(base + path);
  await p.waitForLoadState("networkidle");
  return { ctx, p, path };
}
for (const [acc, route] of routes) {
  const { ctx, p, path } = await open(acc, route);
  await p.evaluate(() => document.fonts.ready);
  const fonts = await p.evaluate(() => {
    const fam = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).fontFamily.split(",")[0].replace(/"/g, "").trim() : null; };
    return { h1: fam("h1"), h2: fam("h2"), body: fam("body"),
      serifLoaded: document.fonts.check('700 40px "Noto Serif Hebrew Variable"', "אור"), sansLoaded: document.fonts.check('400 16px "Noto Sans Hebrew Variable"', "אור"),
      loadedFaces: [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family).filter((v, i, a) => a.indexOf(v) === i) };
  });
  // keyboard traversal
  await p.mouse.click(5, 5); await p.keyboard.press("Home");
  const stops = []; const seen = new Set(); let trap = false; let segHops = 0;
  for (let i = 0; i < 60; i++) {
    await p.keyboard.press("Tab");
    const s = await p.evaluate(() => {
      const e = document.activeElement; if (!e || e === document.body) return null;
      const st = getComputedStyle(e); const r = e.getBoundingClientRect();
      const ring = (x) => { const c = getComputedStyle(x); return (c.outlineStyle !== "none" && parseFloat(c.outlineWidth) >= 2) || c.boxShadow !== "none"; };
      // the indicator may be drawn by the element or by its wrapper via :focus-within (e.g. a search pill)
      const visible = ring(e) || (e.parentElement ? ring(e.parentElement) : false);
      const lbl = (e.id && document.querySelector(`label[for="${e.id}"]`)?.textContent) || e.closest("label")?.textContent || (e.getAttribute("aria-labelledby") || "").split(" ").map((i) => document.getElementById(i)?.textContent ?? "").join(" ");
      const name = (e.getAttribute("aria-label") || lbl || e.textContent || e.getAttribute("title") || "").trim().slice(0, 40);
      return { tag: e.tagName.toLowerCase(), name, visibleIndicator: visible, onScreen: r.width > 0 && r.height > 0, key: (() => { const w = window; w.__qk ??= new WeakMap(); w.__qn ??= 0; if (!w.__qk.has(e)) w.__qk.set(e, ++w.__qn); return String(w.__qk.get(e)); })(), segmented: /^(date|time|datetime-local)$/.test(e.getAttribute("type") ?? "") };
    });
    if (!s) break;
    // native date/time inputs keep focus while Tab walks their day/month/year segments: not a trap
    if (stops.at(-1)?.key === s.key) { if (s.segmented && ++segHops < 6) continue; trap = true; break; }
    segHops = 0;
    if (seen.has(s.key) && stops[0]?.key === s.key) break; // wrapped around
    seen.add(s.key); stops.push(s);
  }
  const kb = { stops: stops.length, noIndicator: stops.filter((s) => !s.visibleIndicator && s.onScreen).map((s) => `${s.tag}:${s.name}`), noName: stops.filter((s) => !s.name).map((s) => s.tag), offscreen: stops.filter((s) => !s.onScreen).map((s) => `${s.tag}:${s.name}`), trap, first: stops.slice(0, 3).map((s) => s.name) };
  await ctx.close();
  // reduced motion
  const rm = await open(acc, route, { reducedMotion: "reduce" });
  const motion = await rm.p.evaluate(() => {
    const anim = document.getAnimations().filter((a) => a.playState === "running").length;
    const tr = [...document.querySelectorAll("body *")].filter((e) => getComputedStyle(e).transitionDuration.split(",").some((d) => parseFloat(d) > 0.01)).map((e) => e.tagName.toLowerCase() + "." + [...e.classList].join(".")).slice(0, 8);
    return { runningAnimations: anim, elementsWithTransitions: tr };
  });
  await rm.ctx.close();
  results.push({ route: path, fonts, keyboard: kb, reducedMotion: motion });
  console.log(path, "| fonts h1:", fonts.h1, "serif:", fonts.serifLoaded, "| tab stops:", kb.stops, "noIndicator:", kb.noIndicator.length, "noName:", kb.noName.length, "trap:", kb.trap, "| RM anims:", motion.runningAnimations, "transitions:", motion.elementsWithTransitions.length);
}
await b.close();
writeFileSync(out, JSON.stringify({ measuredAt: new Date().toISOString(), results }, null, 1));
