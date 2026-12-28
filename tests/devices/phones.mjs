// One small set of actions for each kind of phone. Taps, swipes and typing go through the phone itself, as from a finger.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const code = (fn, args) => `(${fn.toString()})(${args.map((a) => JSON.stringify(a)).join(",")})`;

async function until(what, fn, ms = 30_000) {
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
    async open(url, ms = 30_000) {
      await own.go(url);
      await until(`${url} to load`, () => run(() => document.readyState === "complete" && !document.querySelector("[aria-busy=true]")), ms);
      await sleep(700);
    },
    path: () => run(() => location.pathname),
  };
  return self;
}

/** Chrome on an Android emulator: Playwright reads the page, adb moves the finger. */
export async function android() {
  const { _android } = await import("playwright");
  const adb = (...args) => execFileSync("adb", args, { encoding: "utf8" });
  adb("reverse", "tcp:3100", "tcp:3100");
  // A slow runner makes the system itself say "isn't responding" over the page.
  adb("shell", "settings", "put", "global", "hide_error_dialogs", "1");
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
  // Where the page starts under Chrome's own bar: one tap on an empty sheet tells it.
  const offset = async () => {
    await page.evaluate(() => {
      const sheet = document.createElement("div");
      sheet.style.cssText = "position:fixed;inset:0;z-index:2147483647";
      window.__tap = null;
      sheet.addEventListener("pointerdown", (e) => { window.__tap = { x: e.clientX, y: e.clientY }; });
      sheet.addEventListener("click", (e) => { e.preventDefault(); sheet.remove(); });
      document.body.append(sheet);
    });
    tapAt(w / 2, h / 2);
    const at = await until("the measuring tap", () => page.evaluate(() => window.__tap));
    await sleep(400);
    const ratio = await page.evaluate(() => devicePixelRatio);
    return { ratio, top: h / 2 - at.y * ratio, left: w / 2 - at.x * ratio };
  };
  return phone("android", {
    about: `${device.model()}, Android ${adb("shell", "getprop", "ro.build.version.release").trim()}, Chrome ${adb("shell", "dumpsys package com.android.chrome").match(/versionName=(\S+)/)?.[1]}`,
    go: async (url) => { await page.goto(url, { waitUntil: "load" }); await clear(); },
    run: (text) => page.evaluate(text),
    async tap(selector) {
      const { ratio, top, left } = await offset();
      const box = await page.evaluate((s) => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, selector);
      tapAt(left + box.x * ratio, top + box.y * ratio);
    },
    type: async (_selector, text) => { adb("shell", "input", "text", text); },
    swipe: async (up, speed = 220) => { adb("shell", "input", "swipe", String(w / 2), String(h * (up ? 0.75 : 0.35)), String(w / 2), String(h * (up ? 0.35 : 0.75)), String(speed)); await sleep(900); },
    shot: async (file) => { writeFileSync(file, await device.screenshot()); },
    hideKeyboard: async () => { adb("shell", "input", "keyevent", "111"); await sleep(600); },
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
    const res = await fetch(base + path, { method, headers: { "content-type": "application/json" }, body: body && JSON.stringify(body) });
    const { value } = await res.json();
    if (!res.ok) throw new Error(`${method} ${path.replace(/[0-9a-f-]{30,}/gi, "id")}: ${value?.message ?? res.status}`);
    return value;
  };
  const started = await call("POST", "/session", { capabilities: { alwaysMatch: {
    platformName: "iOS", browserName: "Safari", "appium:automationName": "XCUITest", "appium:udid": process.env.IOS_UDID,
    "appium:usePreinstalledWDA": true, "appium:prebuiltWDAPath": process.env.WDA_PATH, "appium:nativeWebTap": true,
    "appium:connectHardwareKeyboard": false, "appium:safariInitialUrl": "", "appium:newCommandTimeout": 300,
    "appium:wdaLaunchTimeout": 240_000, "appium:webviewConnectTimeout": 60_000, "appium:simulatorStartupTimeout": 300_000,
  } } });
  const at = `/session/${started.sessionId}`;
  const execute = (script, args = []) => call("POST", `${at}/execute/sync`, { script, args });
  const element = async (selector) => Object.values(await call("POST", `${at}/element`, { using: "css selector", value: selector }))[0];
  return phone("ios", {
    about: `${started.capabilities.deviceName}, iOS ${started.capabilities.platformVersion}, Safari`,
    go: (url) => call("POST", `${at}/url`, { url }),
    run: (text) => execute(`return ${text}`),
    tap: async (selector) => { await call("POST", `${at}/element/${await element(selector)}/click`, {}); },
    type: async (selector, text) => { await call("POST", `${at}/element/${await element(selector)}/value`, { text }); },
    swipe: async (up, velocity = 1800) => { await execute("mobile: swipe", [{ direction: up ? "up" : "down", velocity }]); await sleep(900); },
    shot: async (file) => { writeFileSync(file, Buffer.from(await call("GET", `${at}/screenshot`), "base64")); },
    hideKeyboard: async () => { await execute("document.activeElement?.blur()"); await sleep(900); },
    around: async () => `${await execute("return location.href + ' ' + (document.querySelector('h1')?.textContent ?? '')")}`,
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
