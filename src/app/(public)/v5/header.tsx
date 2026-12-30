"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { WA } from "./wa-links";

const LINKS = [["sec-about", "היכרות"], ["sec-tracks", "מסלולים"], ["sec-app", "האפליקציה"], ["sec-fitcheck", "למי מתאים"], ["sec-questionnaire", "שאלון"], ["sec-faq", "שאלות"]] as const;
const MOBILE = [["sec-about", "היכרות"], ["sec-tracks", "מסלולים"], ["sec-app", "הצצה לאפליקציה"], ["sec-fitcheck", "למי זה מתאים"], ["sec-questionnaire", "שאלון התאמה"], ["sec-faq", "שאלות נפוצות"]] as const;

export function Header({about,tracks}:{about:boolean;tracks:boolean}) {
  const visible=([id]:readonly [string,string])=>id==="sec-about"?about:id==="sec-tracks"?tracks:true;
  const menu = useRef<HTMLDetailsElement>(null);
  // The element opens and closes by itself, also before this code arrives. This only adds the other ways out:
  // a tap anywhere else, Escape, and reading on down the page. It always listens, so a quick second touch is never missed.
  useEffect(() => {
    const box = menu.current;
    if (!box) return;
    let from = window.scrollY;
    const mark = () => { from = window.scrollY; };
    const outside = (e: Event) => { if (box.open && !box.contains(e.target as Node)) box.open = false; };
    const key = (e: KeyboardEvent) => { if (box.open && e.key === "Escape") { box.open = false; box.querySelector("summary")?.focus(); } };
    const scroll = () => { if (box.open && Math.abs(window.scrollY - from) > 40) box.open = false; };
    const summary = box.querySelector("summary");
    summary?.addEventListener("click", mark);
    document.addEventListener("pointerdown", outside); document.addEventListener("focusin", outside); document.addEventListener("keydown", key);
    window.addEventListener("scroll", scroll, { passive: true });
    return () => { summary?.removeEventListener("click", mark); document.removeEventListener("pointerdown", outside); document.removeEventListener("focusin", outside); document.removeEventListener("keydown", key); window.removeEventListener("scroll", scroll); };
  }, []);
  return (
    <header className="v5-lp-pill">
      <a className="v5-lp-pill__brand" href="#sec-hero" aria-label="Or Zandbank — דף הבית">
        <img className="v5-brand-logo-img" src="/or/lp/v5/logo.webp" alt="Or Zandbank" />
      </a>
      <nav className="v5-lp-pill__links" aria-label="ניווט באתר">
        {LINKS.filter(visible).map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
      </nav>
      <div className="v5-lp-pill__actions">
        <Link className="v5-btn v5-btn--sm v5-btn--quiet v5-lp-pill__login" href="/login">כניסה לחשבון</Link>
        <a className="v5-btn v5-btn--sm v5-btn--accent" target="_blank" rel="noopener noreferrer" href={WA.general}>וואטסאפ<span className="v5-sr-only"> (נפתח בחלון חדש)</span></a>
        <details className="v5-lp-menu" ref={menu}>
          <summary className="v5-iconbtn" aria-label="תפריט">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M5 7h14" /><path d="M5 12h14" /><path d="M5 17h14" /></svg>
          </summary>
          <nav className="v5-lp-menu__panel" aria-label="ניווט נייד" onClick={(e) => { if ((e.target as HTMLElement).closest("a") && menu.current) menu.current.open = false; }}>
            {MOBILE.filter(visible).map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
            <Link className="v5-btn v5-btn--sm v5-btn--quiet" href="/login" >כניסה לחשבון</Link>
          </nav>
        </details>
      </div>
    </header>
  );
}
