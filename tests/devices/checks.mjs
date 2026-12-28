// Runs inside the phone's browser. Every function is sent as text, so it must stay self-contained.

/** Faults that a person sees at once: a page wider than the screen, controls cut off, fields the phone zooms into. */
export function audit() {
  const found = [], width = document.documentElement.clientWidth;
  const shown = (e) => {
    const s = getComputedStyle(e), b = e.getBoundingClientRect();
    return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05 && b.width > 1 && b.height > 1 &&
      e.checkVisibility() && !e.closest("[inert],[aria-hidden=true],.sr-only,.v5-sr-only");
  };
  const name = (e) => `${e.tagName.toLowerCase()} "${(e.getAttribute("aria-label") || e.textContent || e.id || "").trim().replace(/\s+/g, " ").slice(0, 30)}"`;
  const scrolls = (e) => {
    for (let p = e.parentElement; p; p = p.parentElement)
      if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth + 1) return true;
    return false;
  };
  if (document.documentElement.scrollWidth > width + 1) found.push(`page is ${document.documentElement.scrollWidth} wide on a screen of ${width}`);
  for (const e of document.querySelectorAll("a,button,input:not([type=hidden]),select,textarea,summary")) {
    if (!shown(e)) continue;
    const b = e.getBoundingClientRect();
    if ((b.left < -1 || b.right > width + 1) && !scrolls(e)) found.push(`outside the screen: ${name(e)}`);
    // iOS enlarges the whole page when a field with smaller text gets the focus.
    if (e.matches("input:not([type=checkbox],[type=radio],[type=file],[type=range],[type=color]),select,textarea") && parseFloat(getComputedStyle(e).fontSize) < 16)
      found.push(`text under 16px in a field: ${name(e)}`);
  }
  const nav = document.querySelector(".bottomnav");
  if (nav && shown(nav)) {
    const b = nav.getBoundingClientRect(), v = window.visualViewport;
    if (b.bottom > v.offsetTop + v.height + 1 || b.left < -1 || b.right > width + 1) found.push("the bottom menu is not wholly on the screen");
    const links = [...nav.querySelectorAll("a")];
    for (const a of links) {
      const r = a.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!a.contains(hit)) found.push(`the bottom menu is covered: ${name(a)}`);
    }
    // What stays in its place while the page scrolls can never be scrolled out from under the menu.
    for (const e of document.querySelectorAll("a,button,input:not([type=hidden]),select,textarea")) {
      let held = e;
      while (held && !/sticky|fixed/.test(getComputedStyle(held).position)) held = held.parentElement;
      if (!held || nav.contains(e) || !shown(e)) continue;
      const r = e.getBoundingClientRect();
      if (nav.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) found.push(`under the bottom menu: ${name(e)}`);
    }
  }
  return found;
}

/** Where the element is on the screen, and how much of the screen the keyboard left. */
export function place(selector) {
  const e = document.querySelector(selector);
  if (!e) return null;
  const b = e.getBoundingClientRect(), v = window.visualViewport;
  return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, focused: document.activeElement === e, value: e.value ?? "",
    scale: v.scale, seenTop: v.offsetTop, seenBottom: v.offsetTop + v.height, seen: v.height };
}

/** Notes where the menu is drawn on every frame, until `watched` reads it. */
export function watch(selector) {
  const e = document.querySelector(selector), seen = new Set(), from = window.scrollY;
  let far = from, on = true, frames = 0;
  const look = () => {
    if (!on) return;
    const b = e.getBoundingClientRect(), s = getComputedStyle(e);
    frames++;
    far = Math.max(far, window.scrollY);
    seen.add([Math.round(b.top), Math.round(b.left), Math.round(b.width), Math.round(b.height), s.opacity, s.visibility].join(" "));
    requestAnimationFrame(look);
  };
  look();
  window.__watched = () => { on = false; return { frames, scrolled: far - from, places: [...seen] }; };
  return true;
}
export function watched() { return window.__watched(); }
