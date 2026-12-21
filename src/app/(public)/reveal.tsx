"use client";
import { useEffect } from "react";

/**
 * Scroll reveal (motion reference: studioY / Momentus, as Or asked): elements marked data-reveal rise and fade in once
 * when they enter the viewport; data-reveal-delay staggers siblings. Content is fully visible without JS, and with
 * prefers-reduced-motion nothing moves (the CSS only hides content once this script has armed the page).
 */
export function Reveal() {
  useEffect(() => {
    const root = document.documentElement;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motion.matches || !("IntersectionObserver" in window)) return;
    const els = [...document.querySelectorAll<HTMLElement>("[data-reveal]")];
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); }
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0 });
    // Anything already on screen stays visible from the first frame (no flash of hidden content).
    const vh = window.innerHeight;
    for (const el of els) { if (el.getBoundingClientRect().top < vh * 0.92) el.classList.add("is-in"); else io.observe(el); }
    root.classList.add("reveal-on");
    // Very tall sections at high zoom may never reach a percentage threshold.
    // Focus must also expose a section before scrolling or observer delivery.
    const revealFocused = (event: FocusEvent) => {
      if (event.target instanceof Element) {
        const section = event.target.closest("[data-reveal]");
        if (section) { section.classList.add("is-in"); io.unobserve(section); }
      }
    };
    const stop = () => {
      io.disconnect();
      root.classList.remove("reveal-on");
      document.removeEventListener("focusin", revealFocused);
      motion.removeEventListener("change", stop);
    };
    document.addEventListener("focusin", revealFocused);
    motion.addEventListener("change", stop);
    return stop;
  }, []);
  return null;
}
