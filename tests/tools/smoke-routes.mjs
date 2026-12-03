// Renders every built route per role and reports status, h1, error-boundary and JS errors.
import { chromium } from "playwright"; import { readFileSync } from "node:fs";
const cred = JSON.parse(readFileSync(".review-credentials.local.json","utf8")); const base="http://127.0.0.1:3100";
const b = await chromium.launch();
for (const [acc, paths] of [[cred.accounts.owner, ["/coach/clients/"+cred.relationships.noa, "/coach/clients/"+cred.relationships.noa+"?tab=training", "/coach/clients/"+cred.relationships.dana+"?tab=tracking", "/coach/clients/"+cred.relationships.noa+"?tab=membership", "/coach/clients/"+(cred.relationships.newbie??cred.relationships.noa)+"?tab=membership", "/coach/messages", "/coach/messages/"+cred.relationships.noa, "/coach/calendar", "/coach/reports", "/coach/settings", "/coach/programs/exercises"]], [cred.accounts.trainee_noa, ["/app", "/app/messages", "/app/calendar", "/app/progress", "/app/account", "/app/account/health"]], [cred.accounts.trainee_new, ["/onboarding"]]]) {
  const ctx = await b.newContext(); if (process.env.OR_V) await ctx.addCookies([{ name: "or_v", value: process.env.OR_V, url: "http://127.0.0.1:3100" }]); const p = await ctx.newPage(); const errs=[]; p.on("pageerror", e=>errs.push(e.message));
  await p.goto(base+"/login"); await p.fill("#email",acc.email); await p.fill("#password",acc.password); await p.click("form:has(#email) button[type=submit]"); await p.waitForURL(/\/(app|coach|onboarding)/);
  for (const path of paths) { const r = await p.goto(base+path); await p.waitForLoadState("networkidle"); const h1 = await p.locator("h1").first().innerText().catch(()=>"-"); const errUi = await p.getByText(/משהו השתבש|לא הצלחנו לטעון/).count(); console.log(r.status(), path.replace(/[0-9a-f-]{36}/,":id"), "|", h1.slice(0,40), errUi?"| ERROR-UI":"", errs.length? "| JS "+errs.splice(0).join(";").slice(0,120):""); }
  await ctx.close();
}
await b.close();
