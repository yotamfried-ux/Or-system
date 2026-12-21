"use client";
import { useEffect, useRef } from "react";

/** Scroll progress bar + scroll-reveal arming (V5 behaviour). Content stays visible without JS. */
export function Chrome() {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = document.querySelector(".v5-root");
    const update = () => {
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const pct = Math.min(100, Math.max(7, 7 + (window.scrollY / max) * 93));
      if (bar.current) bar.current.style.width = `${pct.toFixed(1)}%`;
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    const els = [...document.querySelectorAll<HTMLElement>("[data-v5-reveal]")];
    let io: IntersectionObserver | undefined;
    if ("IntersectionObserver" in window) {
      io = new IntersectionObserver((entries) => {
        for (const e of entries) if (e.isIntersecting) { e.target.classList.add("v5-is-in"); io?.unobserve(e.target); }
      }, { threshold: 0.08 });
      els.forEach((el) => io!.observe(el));
      root?.classList.add("v5-armed");
    }
    return () => { window.removeEventListener("scroll", update); window.removeEventListener("resize", update); io?.disconnect(); root?.classList.remove("v5-armed"); };
  }, []);
  return <div className="v5-lime-progress-track" aria-hidden="true"><div className="v5-lime-progress-fill" ref={bar}></div></div>;
}
