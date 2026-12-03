// Lists elements that overflow the viewport for one route/width/variant (diagnostic).
import { chromium } from "playwright"; import { readFileSync } from "node:fs";
const [, , role, path, w, v] = process.argv; const cred = JSON.parse(readFileSync(".review-credentials.local.json", "utf8")); const base = "http://127.0.0.1:3100";
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: Number(w), height: 800 } }); if (v) await ctx.addCookies([{ name: "or_v", value: v, url: base }]);
const p = await ctx.newPage(); const a = cred.accounts[role]; await p.goto(base + "/login"); await p.fill("#email", a.email); await p.fill("#password", a.password); await p.click("form:has(#email) button[type=submit]"); await p.waitForURL(/\/(app|coach)/);
await p.goto(base + path); await p.waitForLoadState("networkidle");
console.log(await p.evaluate(() => ["html","body",".shell",".shell__main","main",".shell__main > *"].map((s) => s + " " + document.querySelector(s)?.getBoundingClientRect().width + " " + getComputedStyle(document.querySelector(s)).minWidth).join("\n")));
console.log(await p.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => e.offsetWidth > 322 && ![...e.children].some((c) => c.offsetWidth > 322)).slice(0, 10).map((e) => e.tagName + "." + [...e.classList].join(".") + " sw=" + e.scrollWidth + " " + (e.textContent ?? "").slice(0, 30)).join("\n")));
console.log(await p.evaluate(() => { const W = document.documentElement.clientWidth; return [...document.querySelectorAll("body *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > W + 1 || r.left < -1); }).slice(0, 8).map((e) => e.tagName + "." + [...e.classList].join(".") + " " + Math.round(e.getBoundingClientRect().left) + ".." + Math.round(e.getBoundingClientRect().right)).join("\n"); }));
await b.close();
