// Width sweep over every built route per role: page-level overflow, out-of-bounds elements and
// clipped field values (value text wider than its input). Usage: node tests/tools/sweep-routes.mjs <out.json> [widths]
import { chromium } from "playwright"; import { readFileSync, writeFileSync } from "node:fs";
const [, , out = "docs/frontend/evidence/sweep-routes.json", widthsArg = "320,390,768,1440"] = process.argv;
const cred = JSON.parse(readFileSync(".review-credentials.local.json", "utf8")); const base = "http://127.0.0.1:3100"; const R = cred.relationships;
const roles = [
  [cred.accounts.owner, ["/coach", "/coach/clients", "/coach/clients/" + R.noa, "/coach/clients/" + R.noa + "?tab=training", "/coach/clients/" + R.dana + "?tab=tracking", "/coach/clients/" + R.noa + "?tab=membership", "/coach/messages", "/coach/messages/" + R.noa, "/coach/calendar", "/coach/reports", "/coach/settings", "/coach/programs", "/coach/programs/exercises"]],
  [cred.accounts.trainee_noa, ["/app", "/app/messages", "/app/calendar", "/app/progress", "/app/account", "/app/account/health"]],
  [cred.accounts.trainee_new, ["/onboarding"]],
  [null, ["/", "/login", "/privacy"]],
];
const probe = () => {
  const w = document.documentElement.clientWidth; let oob = 0;
  for (const e of document.querySelectorAll("body *")) { const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue; const st = getComputedStyle(e); if (st.position === "fixed") continue;
    let a = e.parentElement, clipped = false; while (a) { if (/auto|scroll|hidden|clip/.test(getComputedStyle(a).overflowX)) { const ar = a.getBoundingClientRect(); if (ar.right <= w + 1 && ar.left >= -1) { clipped = true; break; } } a = a.parentElement; }
    if (!clipped && (r.right > w + 1 || r.left < -1)) oob++; }
  const clippedInputs = [...document.querySelectorAll("input:not([type=hidden]):not([type=radio]):not([type=checkbox]):not([type=date]):not([type=time]), select")].filter((e) => e.getBoundingClientRect().width && e.scrollWidth > e.clientWidth + 1 && /^[\d.,:\s-]+$/.test(e.value ?? "")).map((e) => e.id + "=" + e.value);
  return { scroll: document.documentElement.scrollWidth - innerWidth, oob, clippedNumeric: clippedInputs };
};
const b = await chromium.launch(); const rows = [];
for (const w of widthsArg.split(",").map(Number)) for (const [acc, paths] of roles) {
  const ctx = await b.newContext({ viewport: { width: w, height: 900 }, locale: "he-IL", timezoneId: "Asia/Jerusalem" }); if (process.env.OR_V) await ctx.addCookies([{ name: "or_v", value: process.env.OR_V, url: "http://127.0.0.1:3100" }]); const p = await ctx.newPage();
  if (acc) { await p.goto(base + "/login"); await p.fill("#email", acc.email); await p.fill("#password", acc.password); await p.click("form:has(#email) button[type=submit]"); await p.waitForURL(/\/(app|coach|onboarding)/); }
  for (const path of paths) { await p.goto(base + path); await p.waitForLoadState("networkidle"); rows.push({ width: w, path: path.replace(/[0-9a-f-]{36}/, ":id"), ...(await p.evaluate(probe)) }); }
  await ctx.close();
}
await b.close();
const bad = rows.filter((r) => r.scroll > 0 || r.oob > 0 || r.clippedNumeric.length);
writeFileSync(out, JSON.stringify({ measuredAt: new Date().toISOString(), checks: rows.length, failing: bad.length, rows }, null, 1));
console.log("checks", rows.length, "failing", bad.length); for (const r of bad) console.log(" ", r.width, r.path, "scroll", r.scroll, "oob", r.oob, r.clippedNumeric.join(" "));
if (bad.length) process.exitCode = 1;
