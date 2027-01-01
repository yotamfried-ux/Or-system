// The app on a simulated phone: `node tests/devices/run.mjs android|ios|trial`.
// Needs the app on port 3100 with `npm run review:seed` data (tests/devices/stack.sh). See docs/runbooks/device-checks.md.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, loadavg } from "node:os";
import * as phones from "./phones.mjs";
import { audit, place, watch, watched } from "./checks.mjs";

const kind = process.argv[2];
if (!Object.hasOwn(phones, kind)) throw new Error("Choose android, ios or trial");
const out = process.env.DEVICE_OUT ?? "test-results/devices";
mkdirSync(out, { recursive: true });
const { accounts, relationships } = JSON.parse(readFileSync(".review-credentials.local.json", "utf8"));
// A person has one session per address. Two names of the same computer keep the coach and the trainee apart.
// Safari needs https to keep a sign-in (tls.mjs).
const site = kind === "ios" ? { trainee: "https://127.0.0.1:3443", coach: "https://localhost:3443" } : { trainee: "http://127.0.0.1:3100", coach: "http://localhost:3100" };

const p = await phones[kind]();
console.log(p.about);
const results = [];
let shots = 0;
async function step(name, fn) {
  const faults = [], began = Date.now();
  try { await fn((fault) => faults.push(fault)); } catch (error) { faults.push(String(error?.message ?? error).split("\n")[0].slice(0, 700)); }
  // What is on the screen outside the page, such as a message of the phone itself.
  const around = faults.length ? await p.around().catch(() => "") : "";
  await p.shot(`${out}/${String(++shots).padStart(2, "0")}-${name.replace(/[^a-z0-9]+/gi, "-")}.png`).catch((e) => faults.push(`no screenshot: ${e.message.slice(0, 120)}`));
  results.push({ name, faults });
  console.log(`${faults.length ? "FAIL" : "ok  "} ${name} (${((Date.now() - began) / 1000).toFixed(1)}s)${faults.map((f) => `\n       ${f}`).join("")}${around && `\n       on the screen: ${around}`}`);
}
const look = async (fault) => { for (const f of await p.run(audit)) fault(f); };
/** Opens a page and sees that it is that page, and not the sign-in in its place. */
const visit = async (who, path, fault) => { await p.open(site[who] + path); const at = await p.path(); if (at !== path.split("?")[0]) fault(`${at} opened in place of ${path}`); };
const page = (who, path) => step(`${who} ${path.replaceAll(/[0-9a-f-]{36}/g, "id")}`, async (fault) => { await visit(who, path, fault); await look(fault); });

/** The same, with everything that folds opened, so that every field on the page is looked at. */
const forms = (who, path) => step(`${who} fields of ${path.replaceAll(/[0-9a-f-]{36}/g, "id")}`, async (fault) => {
  await visit(who, path, fault);
  await p.run(() => { for (const d of document.querySelectorAll("main details")) d.open = true; });
  await look(fault);
});

/** Sees that the element is between the top of the screen and the keyboard. While its keyboard is open Safari's
 *  own numbers put a field that is in plain sight above what is visible, so on the iPhone the phone is asked where things are. */
async function inSight(selector, name, fault) {
  const page = await p.run(place, selector), at = p.onScreen ? await p.onScreen(selector) : page;
  const say = (o) => `${Math.round(o.top)}-${Math.round(o.bottom)}, visible ${Math.round(o.seenTop)}-${Math.round(o.seenBottom)}`;
  if (p.onScreen) console.log(`     ${selector} on the screen: ${say(at)}; in the page: ${say(page)}; bars: ${at.bars.map((b) => `${b.top}-${b.bottom}`).join(" ")}`);
  if (at.top < at.seenTop - 1 || at.bottom > at.seenBottom + 1) fault(`${name} is behind the keyboard: ${say(at)}`);
}
/** Tap a field, wait for the keyboard, and see that the field stays in sight and the page is not enlarged. */
async function focus(selector, fault) {
  const before = await p.run(place, selector);
  // The page itself notes when the finger, the focus and the keyboard came, and how long it stood still. The phone and
  // this computer share one clock, so a late keyboard can be told from a page that did not answer.
  await p.run(() => {
    window.__came?.stop();
    const came = window.__came = { finger: 0, focus: 0, keyboard: 0, still: 0 }, high = visualViewport.height, off = new AbortController();
    const note = (target, event, key, when = () => true) => target.addEventListener(event, () => { if (when()) came[key] = Date.now(); }, { capture: true, signal: off.signal });
    // The finger that brought the focus, and not the measuring tap before it.
    note(window, "pointerup", "finger", () => !came.focus); note(window, "focusin", "focus", () => !came.focus);
    note(visualViewport, "resize", "keyboard", () => !came.keyboard && visualViewport.height < high - 100);
    let last = Date.now();
    const beat = setInterval(() => { const now = Date.now(); came.still = Math.max(came.still, now - last); last = now; }, 100);
    came.stop = () => { off.abort(); clearInterval(beat); };
    return true;
  });
  const from = Date.now(), waited = [];
  const mark = async (name, work) => { const began = Date.now(); try { return await work(); } finally { waited.push(`${name} ${began - from}-${Date.now() - from}`); } };
  try {
    await mark("tap", () => p.tap(selector));
    await mark("focus", () => p.until(`${selector} to take the focus`, async () => (await p.run(place, selector))?.focused, 20_000));
    if (kind !== "trial") await mark("keyboard", () => p.until("the keyboard to open", async () => (await p.run(place, selector)).seen < before.seen - 100, 20_000));
  } finally {
    const came = await p.run(() => { const { finger, focus, keyboard, still, stop } = window.__came; stop(); return { finger, focus, keyboard, still, seen: visualViewport.height }; }).catch(() => null);
    const at = (t) => t ? `${t - from}` : "never";
    console.log(`     ${selector}, ms from the start: asked ${waited.join(", ")}; the page got finger ${came && at(came.finger)}, focus ${came && at(came.focus)}, keyboard ${came && at(came.keyboard)}, stood still ${came?.still}; visible ${Math.round(before.seen)} -> ${Math.round(came?.seen)}; load ${loadavg()[0].toFixed(1)} on ${cpus().length} cores`);
  }
  await p.sleep(900);
  const now = await p.run(place, selector);
  if (Math.abs(now.scale - 1) > 0.01) fault(`the page was enlarged ${now.scale.toFixed(2)} times on focus`);
  await inSight(selector, "the field", fault);
}
async function signIn(who, account, home) {
  await step(`${who} signs in with the keyboard`, async (fault) => {
    await p.open(`${site[who]}/login`);
    await look(fault);
    await focus("#email", fault);
    await p.shot(`${out}/keyboard-login-${who}.png`);
    await p.type("#email", account.email);
    await p.hideKeyboard();
    await focus("#password", fault);
    await p.type("#password", account.password);
    await p.hideKeyboard();
    await p.tap("button[type=submit].auth-submit");
    await p.until(home, async () => (await p.path()) === home);
  });
}
const menu = (who, home) => step(`${who} bottom menu`, async (fault) => {
  await visit(who, home, fault);
  const links = await p.run(() => [...document.querySelectorAll(".bottomnav a")].map((a) => a.getAttribute("href")));
  if (links.length < 4) fault(`only ${links.length} places in the bottom menu`);
  for (const href of [...links.slice(1), links[0]]) {
    await p.tap(`.bottomnav a[href="${href}"]`);
    const tapped = Date.now();
    await p.until(`${href} after a tap on the menu`, async () => (await p.path()) === href);
    if (Date.now() - tapped > 10_000) console.log(`     ${href} came ${((Date.now() - tapped) / 1000).toFixed(0)}s after the tap`);
    await p.sleep(500);
    for (const f of await p.run(audit)) fault(`${href}: ${f}`);
  }
});
const chat = (who, path) => step(`${who} writes a message`, async (fault) => {
  await visit(who, path, fault);
  await look(fault);
  await focus("#chat-body", fault);
  await p.type("#chat-body", "Hello");
  await inSight(".chat__send", "the send button", fault);
  await p.shot(`${out}/keyboard-chat-${who}.png`);
  await p.hideKeyboard();
});
/** A window that rises over the page: wholly on the screen, its last button can be pressed, and `leave` closes it. */
const sheet = (who, path, opener, leave, then) => step(`${who} window of ${path}`, async (fault) => {
  await visit(who, path, fault);
  const before = await p.run(place, opener);
  await p.tap(opener);
  await p.until("the window to open", () => p.run(() => !!document.querySelector("[role=dialog]")), 10_000);
  await p.sleep(600);
  for (const f of await p.run(() => {
    const d = document.querySelector("[role=dialog]"), b = d.getBoundingClientRect(), found = [];
    if (b.left < -1 || b.right > innerWidth + 1 || b.top < -1 || b.bottom > innerHeight + 1) found.push(`the window is cut: ${[b.left, b.top, b.right, b.bottom].map(Math.round)} of ${innerWidth},${innerHeight}`);
    if (d.scrollWidth > d.clientWidth + 1) found.push("the window scrolls sideways");
    const last = [...d.querySelectorAll("button")].at(-1), r = last.getBoundingClientRect();
    if (d.scrollHeight <= d.clientHeight + 1 && !last.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) found.push("the last button of the window is covered");
    return found;
  })) fault(f);
  await p.shot(`${out}/window-${opener.replace(/[^a-z]+/gi, "-")}.png`);
  await p.tap(leave);
  await p.until("the window to close", () => p.run(() => !document.querySelector("[role=dialog]")), 10_000);
  if (then) {
    const full = before.seen, state = () => p.run(place, then);
    await p.until(`${then} after the window`, async () => (await state())?.focused, 10_000);
    await p.sleep(1_500);
    // Some phones open the keyboard at once. It covers the bottom menu, as it should, and must not cover the field.
    if ((await state()).seen < full - 100) { await inSight(then, "the field", fault); await p.shot(`${out}/keyboard-after-window.png`); }
    await p.hideKeyboard();
  }
  await look(fault);
});

try {
  // The first page after the phone starts is slow; that time is not the app's.
  for (let i = 0; i < 4; i++) {
    const problem = await p.open(`${site.trainee}/online`, 60_000).then(async () => !p.shows || await p.shows() ? null : "not on the screen", (e) => e.message);
    if (!problem) break;
    console.log(`     the phone is not ready: ${problem.slice(0, 300)}`);
  }
  await step("landing menu holds still while scrolling", async (fault) => {
    await p.open(`${site.trainee}/`);
    await look(fault);
    await p.swipe(true); // past the point where the menu starts to stick
    await p.run(watch, ".v5-lp-pill");
    for (const up of [true, true, true, true, false, true, false]) await p.swipe(up);
    const { frames, scrolled, places } = await p.run(watched);
    console.log(`     ${frames} frames, ${Math.round(scrolled)}px, menu places: ${places.join(" | ")}`);
    // The Android emulator draws this page without a graphics card, a few frames a second. The iPhone shows it at full speed.
    if (frames < (kind === "android" ? 6 : 60) || scrolled < 600) fault(`the page hardly moved: ${frames} frames, ${Math.round(scrolled)}px`);
    if (places.length > 1) fault(`the menu was drawn in ${places.length} places`);
  });
  await step("landing menu opens and closes", async (fault) => {
    await p.open(`${site.trainee}/`);
    await p.sleep(1500);
    const open = () => p.run(() => document.querySelector(".v5-lp-menu").open);
    // What the person feels: how long the menu takes after the finger, and the longest time the page stood still.
    await p.run(() => {
      const menu = document.querySelector(".v5-lp-menu"), felt = window.__felt = { taps: [], still: 0 };
      let last = performance.now(), finger = 0;
      setInterval(() => { const now = performance.now(); felt.still = Math.max(felt.still, now - last); last = now; }, 50);
      addEventListener("pointerup", (e) => { finger = e.timeStamp; }, true);
      menu.addEventListener("toggle", () => { felt.taps.push(Math.round(performance.now() - finger)); });
      return true;
    });
    const button = ".v5-lp-menu > summary";
    await p.tap(button); await p.until("the menu to open", open, 10_000);
    await p.sleep(400);
    const cut = await p.run(() => { const r = document.querySelector(".v5-lp-menu__panel").getBoundingClientRect(); return r.left < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight ? `${r.left}-${r.right}, ends at ${r.bottom} of ${innerHeight}` : ""; });
    if (cut) fault(`the menu is cut: ${cut}`);
    await p.shot(`${out}/landing-menu.png`);
    await p.tap(button); await p.until("the button to close the menu", async () => !await open(), 10_000);
    await p.tap(button); await p.until("the menu to open again", open, 10_000);
    await p.swipe(true); await p.until("reading on to close the menu", async () => !await open(), 10_000);
    const felt = await p.run(() => window.__felt);
    console.log(`     the menu answered after ${felt.taps.join(", ")}ms; the page stood still for ${Math.round(felt.still)}ms at most`);
  });
  for (const path of ["/online", "/register", "/reset", "/accessibility"]) await page("trainee", path);

  await signIn("trainee", accounts.trainee_noa, "/app");
  await menu("trainee", "/app");
  for (const path of ["/app/program", "/app/progress", "/app/groups", "/app/account"]) await page("trainee", path);
  for (const path of ["/app/progress?part=entry", "/app/program", "/app/program?part=workouts", "/app/progress?part=measure&all=1"]) await forms("trainee", path);
  await sheet("trainee", "/app/program?part=workouts", ".effort-ask", "[role=dialog] .btn--primary");
  await sheet("trainee", "/app/progress?part=measure&all=1", ".ms-open", "[role=dialog] .ms-all li:nth-child(3) button", "#ms-value");
  await chat("trainee", "/app/messages");

  await signIn("coach", accounts.owner, "/coach");
  await menu("coach", "/coach");
  const client = relationships.noa;
  for (const path of ["/coach/calendar?way=online", `/coach/clients/${client}?tab=training`, `/coach/clients/${client}?tab=tracking`,
    `/coach/programs/for/${client}`, "/coach/programs/exercises", "/coach/progress", "/coach/reports", "/coach/settings"]) await page("coach", path);
  for (const path of [`/coach/calendar?rel=${client}`, `/coach/clients/${client}?tab=membership`, "/coach/settings/hours", "/coach/settings/closed", "/coach/settings/tracking", "/coach/settings/prices", "/coach/reports"]) await forms("coach", path);
  await chat("coach", `/coach/messages/${client}`);
} finally { await p.close().catch(() => {}); }

const failed = results.filter((r) => r.faults.length);
writeFileSync(`${out}/results.json`, JSON.stringify({ phone: p.about, results }, null, 2));
if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${p.about}\n\n${results.map((r) => `- ${r.faults.length ? "❌" : "✅"} ${r.name}${r.faults.map((f) => `\n  - ${f}`).join("")}`).join("\n")}\n`, { flag: "a" });
console.log(`${results.length - failed.length} of ${results.length} passed`);
process.exitCode = failed.length ? 1 : 0;
