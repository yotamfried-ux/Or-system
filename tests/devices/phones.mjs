// One small set of actions for each kind of phone. Taps, swipes and typing go through the phone itself, as from a finger.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { request } from "node:http";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** How long a page may take. The simulated iPhone shares three cores with the app, its database and the checks. */
const patience = process.argv[2] === "ios" ? 120_000 : 30_000;
const code = (fn, args) => `(${fn.toString()})(${args.map((a) => JSON.stringify(a)).join(",")})`;

async function until(what, fn, ms = patience) {
  for (const end = Date.now() + ms; ;) {
    const value = await fn().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`Waited ${ms / 1000}s for ${what}`);
    await sleep(300);
  }
}

/** Actions built from the few that differ between phones. */
function phone(name, own) {
  const run = (fn, ...args) => own.run(code(fn, args));
  const self = {
    ...own, name, run, sleep, until,
    async open(url, ms = patience) {
      // Safari can name the new address while the page before it is still there, whole and loaded. The mark goes away with that page.
      await run(() => { window.__before = true; return true; }).catch(() => null);
      await own.go(url);
      await until(`${url} to load`, () => run(() => !window.__before && document.readyState === "complete" && !!document.querySelector("h1") && !document.querySelector("[aria-busy=true]")), ms).catch(async (error) => {
        const state = await run(() => `${window.__before ? "still the page before, " : ""}${document.readyState}, title: ${document.querySelector("h1")?.textContent ?? "none"}, busy: ${document.querySelector("[aria-busy=true]")?.className ?? "none"}, not here yet: ${[...document.images].filter((i) => !i.complete).map((i) => i.currentSrc || i.src).join(" ")}`).catch((e) => `no answer (${e.message.slice(0, 120)})`);
        throw new Error(`${error.message}: ${state}`);
      });
      await sleep(700);
    },
    path: () => run(() => location.pathname),
    /** What is below the edge of a low screen is scrolled to first, as a person would. */
    async tap(selector) {
      const moved = await run((s) => {
        const e = document.querySelector(s), b = e.getBoundingClientRect(), v = visualViewport, middle = (b.top + b.bottom) / 2;
        if (middle + 12 < Math.min(v.offsetTop + v.height, innerHeight) && middle > 0) return false;
        e.scrollIntoView({ block: "center", behavior: "instant" });
        return true;
      }, selector);
      if (moved) await sleep(600);
      await run(() => {
        window.__pressed = null;
        document.addEventListener("click", (e) => { if (e.target.id !== "measuring-tap") window.__pressed ??= [e.target, Math.round(e.clientX), Math.round(e.clientY)]; }, { capture: true });
        return true;
      });
      await own.tap(selector);
      await sleep(400);
      // A finger that lands beside what it aims at says so at once, and not as a page that never came.
      const missed = await run((s) => {
        const e = document.querySelector(s), b = e?.getBoundingClientRect(), p = window.__pressed;
        if (!e || p === undefined || p && e.contains(p[0])) return null;
        const v = visualViewport;
        return `pressed ${p ? `${p[0].tagName}.${p[0].className} at ${p[1]},${p[2]}` : "nothing"}; it is at ${Math.round(b.left)},${Math.round(b.top)}-${Math.round(b.right)},${Math.round(b.bottom)}, visible ${Math.round(v.offsetTop)}-${Math.round(v.offsetTop + v.height)} of ${innerHeight}, scrolled ${Math.round(scrollY)}`;
      }, selector).catch(() => null);
      if (missed) console.log(`     ${selector}${moved ? " (scrolled to first)" : ""}: ${missed}`);
    },
  };
  return self;
}

/** Where a finger must land for a place on the page. The page starts somewhere under the browser's own bar, and one tap
 *  well inside the screen, on an empty sheet over the page, tells where. */
async function aim(run, tapAt, clear, x, y, selector) {
  let at = null;
  for (let i = 0; !at && i < 4; i++) {
    if (i) await clear(); // the tap never came: something of the phone lies over the page
    await run(() => {
      document.getElementById("measuring-tap")?.remove();
      const sheet = document.createElement("div");
      sheet.id = "measuring-tap";
      // An open window makes the rest of the page deaf to fingers, and the sheet with it. The tap would then press the window itself.
      sheet.style.cssText = "position:fixed;inset:0;z-index:2147483647;pointer-events:auto";
      window.__tap = null;
      // The page must not notice it: a tap beside an open menu closes the menu.
      sheet.addEventListener("pointerdown", (e) => { e.stopPropagation(); window.__tap = { x: e.clientX, y: e.clientY }; });
      sheet.addEventListener("click", (e) => { e.preventDefault(); sheet.remove(); });
      document.body.append(sheet);
      return true;
    });
    await tapAt(x, y);
    at = await until("the measuring tap", () => run(() => window.__tap), 12_000).catch(() => null);
  }
  if (!at) { await run(() => document.getElementById("measuring-tap")?.remove()); throw new Error("no tap reached the page"); }
  await sleep(400);
  const box = await run((s) => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, ratio: devicePixelRatio }; }, selector);
  return { dx: box.x - at.x, dy: box.y - at.y, ratio: box.ratio };
}

/** Chrome on an Android emulator: Playwright reads the page, adb moves the finger. */
export async function android() {
  const { _android } = await import("playwright");
  const adb = (...args) => execFileSync("adb", args, { encoding: "utf8" });
  adb("reverse", "tcp:3100", "tcp:3100");
  // A slow runner makes the system itself say "isn't responding" over the page.
  adb("shell", "settings", "put", "global", "hide_error_dialogs", "1");
  // The emulator sometimes takes this computer's keyboard for one that is plugged into the phone, and then shows none of its own.
  adb("shell", "settings", "put", "secure", "show_ime_with_hard_keyboard", "1");
  // Without this Chrome asks for it over the page.
  adb("shell", "pm", "grant", "com.android.chrome", "android.permission.POST_NOTIFICATIONS");
  const [device] = await _android.devices();
  await device.shell("am force-stop com.android.chrome");
  const context = await device.launchBrowser({ locale: "he-IL" });
  const page = context.pages()[0] ?? await context.newPage();
  const [w, h] = adb("shell", "wm", "size").match(/(\d+)x(\d+)\s*$/).slice(1).map(Number);
  const tapAt = (x, y) => adb("shell", "input", "tap", String(Math.round(x)), String(Math.round(y)));
  const screen = () => { try { return adb("exec-out", "uiautomator", "dump", "/dev/tty"); } catch { return ""; } };
  /** Answers what the phone itself puts over the page: a slow part of the system, or an offer of Chrome. */
  const clear = async () => {
    for (let i = 0; i < 4; i++) {
      const at = screen().match(/text="(?:Wait|No thanks)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/)?.slice(1).map(Number);
      if (!at) return;
      tapAt((at[0] + at[2]) / 2, (at[1] + at[3]) / 2);
      await sleep(1_500);
    }
  };
  return phone("android", {
    about: `${device.model()}, Android ${adb("shell", "getprop", "ro.build.version.release").trim()}, Chrome ${adb("shell", "dumpsys package com.android.chrome").match(/versionName=(\S+)/)?.[1]}`,
    go: async (url) => { await page.goto(url, { waitUntil: "load" }); await clear(); },
    run: (text) => page.evaluate(text),
    async tap(selector) {
      const { dx, dy, ratio } = await aim((fn, ...args) => page.evaluate(code(fn, args)), tapAt, clear, w / 2, h / 2, selector);
      tapAt(w / 2 + dx * ratio, h / 2 + dy * ratio);
    },
    type: async (_selector, text) => { adb("shell", "input", "text", text); },
    swipe: async (up, speed = 220) => { adb("shell", "input", "swipe", String(w / 2), String(h * (up ? 0.75 : 0.35)), String(w / 2), String(h * (up ? 0.35 : 0.75)), String(speed)); await sleep(900); },
    shot: async (file) => { writeFileSync(file, await device.screenshot()); },
    hideKeyboard: async () => {
      const left = () => page.evaluate(() => visualViewport.height * visualViewport.scale > document.documentElement.clientHeight - 100);
      // The back button, as a person closes it. "Escape" of a computer's keyboard often left it open over the password.
      // Pressed only while the keyboard is there: without one it leaves the page.
      for (let press = 1; !(await left()); press++) {
        adb("shell", "input", "keyevent", "KEYCODE_BACK");
        await until("the keyboard to leave", left, 5_000).catch((error) => { if (press === 3) throw error; console.log(`     the keyboard stayed after press ${press}`); });
      }
      await sleep(600);
    },
    around: async () => {
      const focus = adb("shell", "dumpsys window | grep -E mCurrentFocus").trim();
      return [focus, ...new Set([...screen().matchAll(/(?:text|content-desc)="([^"]+)"/g)].map((m) => m[1].slice(0, 60)))].slice(0, 25).join(" | ");
    },
    close: async () => { await context.close(); await device.close(); },
  });
}

/** Safari on an iOS simulator, through Appium. */
export async function ios() {
  const base = process.env.APPIUM_URL ?? "http://127.0.0.1:4723";
  const call = async (method, path, body) => {
    // Not fetch: it gives up after five minutes, and a slow Mac may need longer to start Safari.
    const began = Date.now(), name = `${method} ${path.replace(/[0-9a-f-]{30,}/gi, "id")}`;
    const { status, text } = await new Promise((resolve, reject) => {
      const req = request(base + path, { method, headers: { "content-type": "application/json" }, timeout: 900_000 }, (res) => {
        let text = "";
        res.setEncoding("utf8").on("data", (part) => { text += part; }).on("end", () => resolve({ status: res.statusCode, text })).on("error", reject);
      });
      req.on("timeout", () => req.destroy(new Error(`${name}: no answer in 15 minutes`))).on("error", reject).end(body && JSON.stringify(body));
    });
    // Tells a phone that stood still from an app that did.
    const seconds = (Date.now() - began) / 1000;
    if (seconds > 15) console.log(`     the phone took ${seconds.toFixed(0)}s for ${name}${body?.script?.startsWith("mobile:") ? ` ${body.script}` : ""}`);
    const { value } = JSON.parse(text);
    if (status >= 400) throw new Error(`${name}: ${value?.message ?? status}`);
    return value;
  };
  const started = await call("POST", "/session", { capabilities: { alwaysMatch: {
    platformName: "iOS", browserName: "Safari", "appium:automationName": "XCUITest", "appium:udid": process.env.IOS_UDID,
    "appium:usePreinstalledWDA": true, "appium:prebuiltWDAPath": process.env.WDA_PATH,
    "appium:connectHardwareKeyboard": false, "appium:safariInitialUrl": "", "appium:newCommandTimeout": 300,
    "appium:wdaLaunchTimeout": 240_000, "appium:webviewConnectTimeout": 60_000, "appium:simulatorStartupTimeout": 300_000,
  } } });
  const at = `/session/${started.sessionId}`;
  // The landing page always moves. The test tool then collects a report about the "busy" app and stands still for minutes.
  await call("POST", `${at}/appium/settings`, { settings: { disableSpindumps: true } });
  const execute = (script, args = []) => call("POST", `${at}/execute/sync`, { script, args });
  const element = async (selector) => Object.values(await call("POST", `${at}/element`, { using: "css selector", value: selector }))[0];
  const run = (fn, ...args) => execute(`return ${code(fn, args)}`);
  const tapAt = (x, y) => execute("mobile: tap", [{ x, y }]);
  /** Runs something in the phone itself, outside the page. */
  const outside = async (fn) => {
    const web = await call("GET", `${at}/context`);
    await call("POST", `${at}/context`, { name: "NATIVE_APP" });
    try { return await fn(); } finally { await call("POST", `${at}/context`, { name: web }); }
  };
  /** Says no to what Safari offers over the page, such as keeping the password. */
  const clear = () => outside(async () => {
    const found = await call("POST", `${at}/elements`, { using: "-ios predicate string", value: "type == 'XCUIElementTypeButton' AND label IN {'Not Now','Never for This Website','Not now'}" });
    for (const one of found.slice(0, 1)) await call("POST", `${at}/element/${Object.values(one)[0]}/click`, {});
    if (found.length) { console.log("     said no to an offer of Safari"); await sleep(1_000); }
  });
  /** Where the phone itself says the element and the keyboard are, in points of the screen. */
  const onScreen = async (selector) => {
    const { kind, width, height, label } = await run((s) => {
      const e = document.querySelector(s), b = e.getBoundingClientRect();
      return { kind: e.matches("textarea") ? "TextView" : e.matches("[type=password]") ? "SecureTextField" : e.matches("input") ? "TextField" : "Button", width: b.width, height: b.height, label: e.getAttribute("aria-label") };
    }, selector);
    const source = await outside(() => call("GET", `${at}/source`));
    const all = (text, type) => [...text.matchAll(new RegExp(`<XCUIElementType${type} [^>]*>`, "g"))].map(([tag]) => {
      const n = (key) => Number(tag.match(new RegExp(` ${key}="(-?[\\d.]+)"`))?.[1]);
      return { label: tag.match(/ label="([^"]*)"/)?.[1], top: n("y"), bottom: n("y") + n("height"), width: n("width"), height: n("height") };
    });
    const web = source.slice(source.indexOf("<XCUIElementTypeWebView"), source.lastIndexOf("</XCUIElementTypeWebView>"));
    const same = all(web, kind).filter((e) => kind === "Button" ? e.label === label : Math.abs(e.width - width) < 3 && Math.abs(e.height - height) < 3);
    const [keyboard] = all(source, "Keyboard"), bars = all(source, "(?:Toolbar|StatusBar)");
    if (same.length !== 1 || !keyboard) throw new Error(`the phone shows ${same.length} of ${selector} (${Math.round(width)}x${Math.round(height)}) and ${keyboard ? "a" : "no"} keyboard; in the page: ${JSON.stringify(all(web, "(?:TextField|SecureTextField|TextView|Button)").slice(-8))}`);
    const status = bars.filter((b) => b.top <= 0).map((b) => b.bottom);
    return { top: same[0].top, bottom: same[0].bottom, seenTop: Math.max(0, ...status), seenBottom: keyboard.top, bars };
  };
  return phone("ios", {
    onScreen,
    /** Whether the phone shows a page, and not Safari's own start page. */
    shows: async () => /<XCUIElementTypeWebView[\s\S]*XCUIElementTypeStaticText[\s\S]*<\/XCUIElementTypeWebView>/.test(await outside(() => call("GET", `${at}/source`))),
    about: `${process.env.IOS_NAME ?? "iPhone"}, iOS ${started.capabilities.platformVersion}, Safari`,
    go: async (url) => { await call("POST", `${at}/url`, { url }); await clear(); },
    run: (text) => execute(`return ${text}`),
    tap: async (selector) => { const { dx, dy } = await aim(run, tapAt, clear, 200, 400, selector); await tapAt(200 + dx, 400 + dy); },
    type: async (selector, text) => { await call("POST", `${at}/element/${await element(selector)}/value`, { text }); },
    swipe: async (up, velocity = 1800) => { await execute("mobile: swipe", [{ direction: up ? "up" : "down", velocity }]); await sleep(900); },
    shot: async (file) => { writeFileSync(file, Buffer.from(await call("GET", `${at}/screenshot`), "base64")); },
    // On a busy Mac the keyboard needs seconds to leave. Whoever measures the screen before that takes the half
    // that is left for the whole of it, and then waits in vain for the next keyboard to make it smaller.
    hideKeyboard: async () => {
      await execute("document.activeElement?.blur()");
      const until = Date.now() + 60_000;
      while (!await execute("return visualViewport.height * visualViewport.scale > document.documentElement.clientHeight - 100")) {
        if (Date.now() > until) throw new Error("Waited 60s for the keyboard to close");
        await sleep(250);
      }
      await sleep(900);
    },
    around: async () => {
      const source = await outside(() => call("GET", `${at}/source`));
      const words = (text) => [...new Set([...text.matchAll(/type="XCUIElementType(?:Button|Alert|Sheet|StaticText)"[^>]*? label="([^"]+)"/g)].map((m) => m[1].slice(0, 40)))];
      const from = source.indexOf("<XCUIElementTypeWebView"), to = source.lastIndexOf("</XCUIElementTypeWebView>");
      return `${await execute("return location.href")} | the phone: ${words(source.slice(0, from) + source.slice(to)).slice(0, 15).join(" | ")} | the page: ${words(source.slice(from, to)).slice(0, 12).join(" | ")}`;
    },
    close: () => call("DELETE", at),
  });
}

/** Chrome on this computer in the shape of a phone. It has no keyboard; it exists to try the checks themselves. */
export async function trial() {
  const { chromium, devices } = await import("playwright");
  const browser = await chromium.launch();
  const page = await browser.newPage({ ...devices["Pixel 7"], locale: "he-IL" });
  return phone("trial", {
    about: "Chrome on this computer", go: (url) => page.goto(url), run: (text) => page.evaluate(text), tap: (s) => page.tap(s),
    type: (s, text) => page.locator(s).pressSequentially(text), hideKeyboard: async () => {},
    swipe: async (up) => { await page.evaluate((y) => window.scrollBy({ top: y, behavior: "smooth" }), up ? 600 : -600); await sleep(900); },
    shot: (file) => page.screenshot({ path: file }), around: async () => page.url(), close: () => browser.close(),
  });
}
