// Blind-round capture: same data, same tool, same widths for every candidate. Usage: node tests/tools/blind-capture.mjs <outDir> <name=base[#variant]>...
import { chromium } from "playwright"; import { mkdirSync, readFileSync } from "node:fs";
const [, , out, ...cands] = process.argv; mkdirSync(out, { recursive: true });
const cred = JSON.parse(readFileSync(".review-credentials.local.json", "utf8")).accounts;
const surfaces = [["landing", null, "/"], ["trainee-today", cred.trainee_noa, "/app"], ["coach-today", cred.owner, "/coach"]];
const b = await chromium.launch();
for (const c of cands) {
  const [name, rest] = c.split("="); const [base, v] = rest.split("#");
  for (const w of [390, 1440]) for (const [s, acc, path] of surfaces) {
    const ctx = await b.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, locale: "he-IL", timezoneId: "Asia/Jerusalem", reducedMotion: "reduce" });
    if (v) await ctx.addCookies([{ name: "or_v", value: v, url: base }]);
    const p = await ctx.newPage();
    if (acc) { await p.goto(base + "/login"); await p.fill("#email", acc.email); await p.fill("#password", acc.password); await p.click("form:has(#email) button[type=submit]"); await p.waitForURL(/\/(app|coach)/); }
    await p.goto(base + path); await p.waitForLoadState("networkidle"); await p.evaluate(() => document.fonts.ready);
    await p.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); await Promise.all([...document.images].map((i) => i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))); await Promise.all([...document.images].map((i) => i.decode().catch(() => null))); }); await p.waitForTimeout(600);
    // Full-page stills paint position:fixed bars at the first-viewport position (mid-page). Pin each fixed bar to the
    // document edge it is anchored to, without changing the viewport (dvh-based layouts must keep their real size).
    await p.evaluate(() => { const H = document.documentElement.scrollHeight;
      for (const el of document.querySelectorAll("body *")) { const st = getComputedStyle(el); if (st.position !== "fixed") continue;
        const r = el.getBoundingClientRect(); if (!r.height) continue;
        const atBottom = st.bottom !== "auto" && (st.top === "auto" || r.top > innerHeight / 2);
        el.style.position = "absolute"; el.style.top = (atBottom ? H - r.height - (parseFloat(st.bottom) || 0) : r.top) + "px"; el.style.bottom = "auto"; } });
    await p.waitForTimeout(200);
    await p.screenshot({ path: `${out}/${name}__${s}__${w}.png`, fullPage: true });
    await ctx.close();
  }
  console.log("captured", name);
}
await b.close();
