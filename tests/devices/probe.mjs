// Temporary: when does Safari bring the writing line of the trainee's conversation above the keyboard?
import { readFileSync, mkdirSync } from "node:fs";
import * as phones from "./phones.mjs";
const { accounts } = JSON.parse(readFileSync(".review-credentials.local.json", "utf8"));
const base = "https://127.0.0.1:3443", p = await phones.ios();
mkdirSync("test-results/devices", { recursive: true });
const path = () => p.path();
for (let i = 0; ; i++) {
  try {
    await p.open(`${base}/login`);
    if (await path() === "/login") {
      for (const [f, v] of [["#email", accounts.trainee_noa.email], ["#password", accounts.trainee_noa.password]]) { await p.tap(f); await p.sleep(4000); await p.type(f, v); await p.hideKeyboard(); }
      await p.tap("button[type=submit].auth-submit");
      await p.until("/app", async () => await path() === "/app");
    }
    break;
  } catch (e) { console.log(`     sign-in: ${e.message.slice(0, 200)}`); if (i === 3) throw e; }
}
async function chat(name, change) {
  try {
    await p.open(`${base}/app/messages`);
    if (change) await p.run(change);
    await p.run(() => {
      const t0 = Date.now(), log = window.__log = [], v = visualViewport;
      const say = (what) => log.push(`${Date.now() - t0}:${what} y${Math.round(scrollY)} o${Math.round(v.offsetTop)} h${Math.round(v.height)}`);
      say(`start doc${document.documentElement.scrollHeight}`);
      addEventListener("scroll", () => say("scroll")); v.addEventListener("scroll", () => say("vscroll")); v.addEventListener("resize", () => say("vresize"));
      addEventListener("focusin", (e) => say(`in-${e.target.id}`)); addEventListener("focusout", () => say("out"));
      new MutationObserver((m) => say(`dom-${m.length}-${m[0].type}-${m[0].target.className || m[0].target.nodeName}`)).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
      return true;
    });
    await p.tap("#chat-body");
    await p.until("keyboard", () => p.run(() => visualViewport.height < 600), 30_000);
    for (const wait of [1000, 5000]) {
      await p.sleep(wait);
      const s = await p.run(() => { const b = document.querySelector("#chat-body").getBoundingClientRect(); return `top ${Math.round(b.top)} y${Math.round(scrollY)} o${Math.round(visualViewport.offsetTop)} h${Math.round(visualViewport.height)}`; });
      const at = await p.onScreen("#chat-body").catch((e) => ({ top: e.message.slice(0, 80) }));
      console.log(`     ${name} +${wait}: ${s}; phone ${Math.round(at.top)}-${Math.round(at.bottom)} keyboard ${at.seenBottom} ${at.seenBottom && at.bottom > at.seenBottom + 1 ? "HIDDEN" : "seen"}`);
    }
    // Can the page bring the field up by itself?
    for (const [how, act] of [["into view", () => { document.querySelector("#chat-body").scrollIntoView({ block: "center" }); return true; }], ["by 200", () => { scrollBy(0, 200); return true; }]]) {
      const before = await p.onScreen("#chat-body").catch(() => null);
      if (!before || before.bottom <= before.seenBottom + 1) break;
      await p.run(act); await p.sleep(1200);
      const at = await p.onScreen("#chat-body").catch((e) => ({ top: e.message.slice(0, 80) }));
      console.log(`       ${how}: phone ${Math.round(at.top)}-${Math.round(at.bottom)}; ${await p.run(() => `y${Math.round(scrollY)} o${Math.round(visualViewport.offsetTop)} max${document.documentElement.scrollHeight - innerHeight}`)}`);
    }
    console.log(`       ${(await p.run(() => window.__log)).join(" | ").slice(0, 1800)}`);
    await p.shot(`test-results/devices/${name}.png`);
    await p.hideKeyboard();
  } catch (e) { console.log(`     ${name}: ${e.message.slice(0, 300)}`); await p.hideKeyboard().catch(() => {}); }
}
const forms = async (path, open) => { await p.open(base + path); if (open) await p.run(() => { for (const d of document.querySelectorAll("main details")) d.open = true; }); };
const noNews = () => { document.querySelector(".news-region")?.remove(); return true; };
const noAsk = () => { const f = window.fetch; window.fetch = (u, o) => String(u).includes("/api/v1/messages") ? new Promise(() => {}) : f(u, o); return true; };
for (const round of [1, 2]) {
  await chat(`fresh-${round}`);
  await forms("/app/account"); await chat(`after-account-${round}`);
  await forms("/app/program", true); await chat(`after-program-open-${round}`);
  await forms("/app/program", true); await chat(`after-program-no-news-${round}`, noNews);
  await forms("/app/program", true); await chat(`after-program-no-ask-${round}`, noAsk);
}
await p.close();
