"use client";
import { useState } from "react";
import { waLink } from "@/content/business";
import { FAQ_ITEMS, FAQ_VISIBLE } from "./data";
import { Words } from "./motion";

const FILTERS = [["all", "הכל"], ["tracks", "מסלולים"], ["beginners", "מתחילים ותוצאות"], ["terms", "מחיר ותנאים"]] as const;

export function FaqSection() {
  const [cat, setCat] = useState<string>("all");
  const [more, setMore] = useState(false);
  const [question, setQuestion] = useState("");
  const href = waLink({ text: "היי אור, " + (question.trim() || "יש לי שאלה לגבי הליווי.") });
  const inCat = FAQ_ITEMS.filter((f) => cat === "all" || f.cat === cat);
  // Or 2026-12-21: 3 questions up front, the rest behind "עוד שאלות" (a category filter shows its whole group).
  const collapsed = cat === "all" && !more;
  return (
    <section id="sec-faq" data-section-key="faq" className="v5-lp-faq2 v5-lp-section" data-v5-reveal="">
      <div className="v5-lp-faq2__head">
        <p className="v5-lp-kicker">שאלות ותשובות</p>
        <h2 className="v5-lp-h2"><Words>שאלות ששואלים אותי</Words></h2>
        <p className="v5-lp-sub">לא מצאתם תשובה? אפשר לשאול אותי ישירות בוואטסאפ.</p>
        <div className="v5-lp-faq-ask">
          <label htmlFor="faq-quick-q" style={{fontSize: '13px', fontWeight: '800', color: 'var(--ink-2)'}}>השאלה שלכם</label>
          <textarea id="faq-quick-q" className="v5-lp-faq-ask__input" rows={2} placeholder="כתבו כאן, והשאלה תצורף להודעה" value={question} onChange={(e) => setQuestion(e.target.value)}></textarea>
          <a className="v5-btn v5-btn--quiet v5-lp-cta" target="_blank" rel="noopener noreferrer" href={href}>לשלוח בוואטסאפ<span className="v5-sr-only"> (וואטסאפ, נפתח בחלון חדש)</span></a>
        </div>
      </div>

      <div>
        <div className="v5-faq-filters" role="group" aria-label="סינון שאלות">
          {FILTERS.map(([k, label]) => <button key={k} type="button" className="v5-faq-filter" aria-pressed={cat === k} onClick={() => setCat(k)}>{label}</button>)}
        </div>
        <div className="v5-lp-faq2__list" id="faq-list">
          {FAQ_ITEMS.map((f) => (
            <details key={f.q} name="faq" hidden={!inCat.includes(f) || (collapsed && inCat.indexOf(f) >= FAQ_VISIBLE)}>
              <summary><span>{f.q}</span><span className="v5-lp-faq2__t">+</span></summary>
              <div className="v5-lp-faq2__a"><p>{f.a}</p></div>
            </details>
          ))}
          {cat === "all" && (
            <button type="button" className="v5-btn v5-btn--quiet v5-lp-faq-more" aria-expanded={more} aria-controls="faq-list" onClick={() => setMore((m) => !m)}>
              {more ? "פחות שאלות" : `עוד שאלות (${FAQ_ITEMS.length - FAQ_VISIBLE})`}
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
