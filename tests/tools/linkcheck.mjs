import { chromium } from "playwright"; import { readFileSync } from "node:fs";
const cred = JSON.parse(readFileSync(".review-credentials.local.json","utf8")).accounts; const base="http://127.0.0.1:3100";
const b = await chromium.launch(); const bad=[]; let checked=0;
for (const acc of [cred.owner, cred.trainee_noa, null]) {
  const ctx = await b.newContext(); const p = await ctx.newPage();
  if (acc) { await p.goto(base+"/login"); await p.fill("#email",acc.email); await p.fill("#password",acc.password); await p.click("form:has(#email) button[type=submit]"); await p.waitForURL(/\/(app|coach)/); }
  const start = acc ? (acc===cred.owner?["/coach","/coach/clients","/coach/programs"]:["/app"]) : ["/","/login","/privacy"];
  const seen=new Set();
  for (const s of start) { await p.goto(base+s); const hrefs = await p.$$eval("a[href^='/']", as=>as.map(a=>a.getAttribute("href"))); for (const h of hrefs) seen.add(h.split("#")[0]); }
  for (const h of seen) { if (!h) continue; const r = await ctx.request.get(base+h, { maxRedirects: 5 }); checked++; if (r.status()>=400) bad.push(`${acc?.email??"anon"} ${h} ${r.status()}`); }
  await ctx.close();
}
await b.close(); console.log("checked", checked, "broken", bad.length); for (const x of bad) console.log(x);
// An unknown URL must answer 404 with the branded Hebrew page (not a 200 or the framework default).
{ const b2 = await chromium.launch(); const p = await (await b2.newContext()).newPage();
  const r = await p.goto(base + "/no-such-page-" + Date.now()); const ok = r.status() === 404 && (await p.locator("h1").innerText()).includes("העמוד הזה לא נמצא") && (await p.getAttribute("html", "dir")) === "rtl";
  console.log("404 page:", r.status(), ok ? "branded Hebrew RTL" : "NOT BRANDED"); if (!ok) process.exitCode = 1; await b2.close(); }
