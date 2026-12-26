import type { Page } from "@playwright/test";
import { contrastRatio, measureContrast } from "./contrast";

const STATES = { normal: [], hover: ["hover"], focus: ["focus", "focus-visible", "focus-within"], active: ["hover", "active", "focus"] } as const;
export type Found = { state: string; what: string; ratio: number; required: number };

/**
 * Text contrast of everything that can be pressed, in the states a pointer, a keyboard and a press put it in.
 * axe reads a page at rest. Here the browser is told that every element is hovered, focused or pressed, as its own
 * developer tools do it. Then the pixels behind the text are measured. Text that melts into its background leaves no
 * pixels to measure, so that is worked out from the computed colours.
 * `pressed` also turns on every toggle, tab and checkbox of the page.
 */
export async function stateContrast(page: Page, label: string, pressed = false): Promise<Found[]> {
  const style = await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}" });
  if (pressed) await page.evaluate(() => {
    for (const name of ["aria-pressed", "aria-selected", "aria-checked"]) for (const el of document.querySelectorAll(`[${name}]`)) el.setAttribute(name, "true");
    for (const el of document.querySelectorAll<HTMLInputElement>("input[type=checkbox],input[type=radio]")) { el.removeAttribute("name"); el.checked = true; }
  });
  const found: Found[] = [];
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable"); await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument", { depth: 0 });
  const { nodeIds } = await cdp.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector: "body *:not(script):not(style):not(svg *)" });
  for (const [state, forced] of Object.entries(STATES)) {
    await Promise.all(nodeIds.map((nodeId) => cdp.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: [...forced] }).catch(() => {})));
    const parts = await page.evaluate(() => {
      document.querySelectorAll("[data-cx]").forEach((el) => el.removeAttribute("data-cx"));
      const rgba = (v: string) => { const m = v.match(/^rgba?\((.+)\)$/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).map(Number); return [r, g, b, a]; };
      const controls = "a[href],button,summary,select,input,textarea,label:has(input),[role=button],[role=tab],[tabindex='0']";
      const out: { sel: string; what: string; color: number[]; back: number[]; min: number }[] = [];
      let n = 0;
      for (const el of document.querySelectorAll<HTMLElement>("body *")) {
        const control = el.closest<HTMLElement>(controls);
        if (!control || el.closest("svg *,[aria-hidden=true],[inert],.sr-only,script,style") || control.matches(":disabled,[aria-disabled=true]") || !el.getClientRects().length) continue;
        const icon = el.tagName === "svg" && !control.textContent?.trim();
        const text = [...el.childNodes].some((x) => x.nodeType === 3 && x.textContent?.trim());
        if (!icon && !text) continue;
        const s = getComputedStyle(el), color = rgba(s.color), box = el.getBoundingClientRect();
        if (!color || s.visibility === "hidden" || box.width <= 1) continue;
        const layers: number[][] = [];
        let painted = false;
        for (let a: Element | null = el; a; a = a.parentElement) {
          const c = getComputedStyle(a);
          if (c.backgroundImage !== "none" || c.position === "fixed" && a !== el && !rgba(c.backgroundColor)?.[3]) painted = true;
          const b = rgba(c.backgroundColor);
          if (b && b[3]) { layers.push(b); if (b[3] === 1) break; }
        }
        let back = [255, 255, 255];
        for (const l of layers.reverse()) back = back.map((v, i) => l[i] * l[3] + v * (1 - l[3]));
        el.dataset.cx = String(++n);
        const size = parseFloat(s.fontSize), large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
        out.push({ sel: `[data-cx="${n}"]`, color, back: painted ? [] : back, min: icon || large ? 3 : 4.5,
          what: `${control.tagName.toLowerCase()}.${String(control.className).trim().split(/\s+/).join(".")}${el === control ? "" : " " + el.tagName.toLowerCase() + (typeof el.className === "string" && el.className ? "." + el.className.split(" ")[0] : "")}: ${(el.textContent || control.getAttribute("aria-label") || "").trim().slice(0, 30)}` });
      }
      return out;
    });
    const add = (i: number, ratio: number) => found.push({ state: `${label}${pressed ? " pressed" : ""} ${state}`, what: parts[i].what, ratio: +ratio.toFixed(2), required: parts[i].min });
    const flat = parts.map((p, i) => ({ p, i })).filter(({ p }) => p.back.length), low = new Set<number>();
    for (const { p, i } of flat) { const ratio = contrastRatio(p.color, p.back); if (ratio < p.min) { low.add(i); add(i, ratio); } }
    const pixels = await measureContrast(page, parts.map((p) => p.sel));
    // A focus ring that crosses the tip of a letter is not a background. A background is behind much of the text.
    const doubt = pixels.failures.filter((f) => f.share > 0.15 && !low.has(f.index));
    if (!doubt.length) continue;
    // A picture of the whole page is taken with the fixed bars across it. What stood behind one is measured again without them.
    const outside = await page.evaluate((sels) => {
      const bars = [...document.querySelectorAll<HTMLElement>("body *")].filter((el) => getComputedStyle(el).position === "fixed");
      const free = sels.map((s) => !bars.some((b) => b.contains(document.querySelector(s))));
      for (const b of bars) if (!sels.some((s, i) => !free[i] && b.contains(document.querySelector(s)))) b.setAttribute("data-cx-bar", "");
      return free;
    }, doubt.map((f) => parts[f.index].sel));
    const hide = await page.addStyleTag({ content: "[data-cx-bar],[data-cx-bar] *{visibility:hidden!important}" });
    const again = doubt.filter((_, i) => outside[i]), second = again.length ? (await measureContrast(page, again.map((f) => parts[f.index].sel))).failures : [];
    await hide.evaluate((el) => (el as Element).remove());
    await page.evaluate(() => document.querySelectorAll("[data-cx-bar]").forEach((el) => el.removeAttribute("data-cx-bar")));
    doubt.forEach((f, i) => { if (!outside[i]) add(f.index, f.ratio); });
    for (const f of second) if (f.share > 0.15) add(again[f.index].index, f.ratio);
  }
  await cdp.detach();
  await style.evaluate((el) => (el as Element).remove());
  return found;
}
/** One line for each cause: the same class in ten rows is one fault. */
export const causes = (found: Found[]) => [...new Map(found.map((f) => [f.state + f.what.split(":")[0], f])).values()].map((f) => `${f.state} · ${f.what} · ${f.ratio} < ${f.required}`);
