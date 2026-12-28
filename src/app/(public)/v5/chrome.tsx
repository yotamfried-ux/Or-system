"use client";
import { useEffect, useRef } from "react";

/** Scroll progress bar + scroll-reveal arming (V5 behaviour). Content stays visible without JS. */
export function Chrome() {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = document.querySelector(".v5-root");
    // Scroll-linked motion (hero copy lift, sections settling in) is driven from here as CSS variables rather than
    // CSS scroll timelines: a scroll-timeline animation never "finishes", which stalls tools (and tests) that wait
    // for page animations to settle. Off entirely when the visitor prefers reduced motion.
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const hero = document.querySelector<HTMLElement>(".v5-lp-hero");
    // Sections settle into place as they enter (scale/lift scrubbed by scroll, reference: momentus). The class is
    // only present while a section is still entering, so a settled section carries no transform at all.
    const panels = [...document.querySelectorAll<HTMLElement>("main [data-v5-reveal]")];
    // Timeline steps light up one by one as the visitor reads down the page.
    const steps = [...document.querySelectorAll<HTMLElement>(".v5-tl-step")];
    const layoutTop = (el: HTMLElement) => { let y = 0; for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) y += n.offsetTop; return y; };
    let frame = 0;
    // A phone browser's own bar folds away while scrolling and changes innerHeight. Following it would nudge every
    // entering section in the middle of a scroll, so on touch the height is read again only when the width changes.
    let vh = window.innerHeight, width = window.innerWidth;
    const paint = () => {
      frame = 0;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const pct = Math.min(100, Math.max(7, 7 + (window.scrollY / max) * 93));
      if (bar.current) bar.current.style.transform = `translateX(${(100 - pct).toFixed(1)}%)`;
      if (still.matches) return;
      if (hero) {
        const r = hero.getBoundingClientRect();
        hero.style.setProperty("--v5-exit", Math.min(1, Math.max(0, -r.top / Math.max(1, r.height))).toFixed(3));
      }
      for (const el of panels) {
        // Measured from layout (offsetTop), never from the transformed box: reading the rect we are about to
        // transform would feed the effect back into itself (seen on WebKit as an element that never settles).
        const top = layoutTop(el) - window.scrollY;
        const p = Math.min(1, Math.max(0, (vh - top) / (vh * 0.42)));
        const entering = p < 0.999 && top < vh + 40;
        el.classList.toggle("v5-scrub", entering);
        if (entering) el.style.setProperty("--v5-in", p.toFixed(3));
      }
      for (const el of steps) if (el.getBoundingClientRect().top < vh * 0.78) el.classList.add("v5-is-lit");
    };
    const update = () => { if (!frame) frame = requestAnimationFrame(paint); };
    const resize = () => {
      if (window.innerWidth !== width || window.matchMedia("(pointer: fine)").matches) { width = window.innerWidth; vh = window.innerHeight; }
      update();
    };
    paint();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", resize);
    // "10+" on the about photo counts up once when it comes into view. Digits are tabular and padded with a figure
    // space, so the badge keeps exactly the width of "10+" on every frame (no layout shift). Server HTML says "10+".
    const countUp = (scope: Element) => {
      const n = scope.querySelector<HTMLElement>(".v5-lp-about2__badge bdi");
      if (!n || still.matches) return;
      const t0 = performance.now(), dur = 1300;
      const tick = (t: number) => {
        const k = Math.min(1, (t - t0) / dur), v = Math.round(10 * (1 - Math.pow(1 - k, 3)));
        n.textContent = `${v < 10 ? "\u2007" : ""}${v}+`;
        if (k < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };
    const els = [...document.querySelectorAll<HTMLElement>("[data-v5-reveal]")];
    let io: IntersectionObserver | undefined;
    if ("IntersectionObserver" in window) {
      io = new IntersectionObserver((entries) => {
        for (const e of entries) if (e.isIntersecting) { e.target.classList.add("v5-is-in"); countUp(e.target); io?.unobserve(e.target); }
      }, { threshold: 0.08 });
      els.forEach((el) => io!.observe(el));
      root?.classList.add("v5-armed");
    }
    return () => { cancelAnimationFrame(frame); window.removeEventListener("scroll", update); window.removeEventListener("resize", resize); io?.disconnect(); root?.classList.remove("v5-armed"); };
  }, []);
  return <div className="v5-lime-progress-track" aria-hidden="true"><div className="v5-lime-progress-fill" ref={bar}></div></div>;
}
