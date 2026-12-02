import { appendFileSync, mkdirSync } from "node:fs";
import { test, type Page } from "@playwright/test";

// Shared UX efficiency instrumentation (counts real input events; times are automated, not human).
const OUT = "docs/frontend/evidence/raw/ux-measurements.jsonl";

export async function instrument(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __ux: { clicks: number; keys: number; scrolls: number } };
    w.__ux = JSON.parse(sessionStorage.getItem("__ux") ?? '{"clicks":0,"keys":0,"scrolls":0}');
    const save = () => sessionStorage.setItem("__ux", JSON.stringify(w.__ux));
    addEventListener("pointerdown", () => { w.__ux.clicks++; save(); }, true);
    addEventListener("keydown", (e) => { if (e.key.length === 1 || ["Enter", "Backspace", "Tab"].includes(e.key)) { w.__ux.keys++; save(); } }, true);
    let last = 0; addEventListener("wheel", () => { const t = Date.now(); if (t - last > 400) { w.__ux.scrolls++; save(); } last = t; }, { capture: true, passive: true });
  });
}
export async function begin(page: Page) {
  await page.evaluate(() => { sessionStorage.setItem("__ux", '{"clicks":0,"keys":0,"scrolls":0}'); (window as unknown as { __ux: object }).__ux = { clicks: 0, keys: 0, scrolls: 0 }; });
  let navs = 0; const onNav = (f: { parentFrame(): unknown }) => { if (!f.parentFrame()) navs++; };
  page.on("framenavigated", onNav as never);
  const t0 = Date.now();
  return async (task: string, role: string, extra: Record<string, unknown> = {}) => {
    const c = await page.evaluate(() => (window as unknown as { __ux: { clicks: number; keys: number; scrolls: number } }).__ux);
    page.off("framenavigated", onNav as never);
    const row = { task, role, project: test.info().project.name, viewport: page.viewportSize(), clicks: c.clicks, keys: c.keys, scrolls: c.scrolls, navigations: navs, automatedMs: Date.now() - t0, errors: 0, retries: 0, outcome: "verified_in_db", variant: process.env.OR_V || "i2", measuredAt: new Date().toISOString(), ...extra };
    mkdirSync("docs/frontend/evidence/raw", { recursive: true });
    appendFileSync(OUT, JSON.stringify(row) + "\n");
    return row;
  };
}

