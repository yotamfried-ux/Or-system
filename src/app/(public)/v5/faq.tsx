"use client";
import { useState } from "react";
import { waLink } from "@/content/business";
import { FAQ_ITEMS } from "./data";

const FILTERS = [["all", "הכל"], ["tracks", "מסלולים"], ["beginners", "מתחילות ותוצאות"], ["terms", "מחיר ותנאים"]] as const;
const SUGGESTIONS = ["כמה זה עולה?", "מתי המחזור הבא?", "מתאים למתחילות?"];

export function FaqSection() {
  const [cat, setCat] = useState<string>("all");
  const [question, setQuestion] = useState("מתאים למתחילות?");
  const href = waLink({ text: "היי אור, " + (question.trim() || "יש לי שאלה לגבי הליווי.") });
  return (
    <section id="sec-faq" data-section-key="faq" className="v5-lp-faq2 v5-lp-section" data-v5-reveal="">
      <div className="v5-lp-faq2__head">
        <p className="v5-lp-kicker">שאלות ותשובות</p>
        <h2 className="v5-lp-h2">שאלות ששואלים אותי</h2>
        <p className="v5-lp-sub">לא מצאתם תשובה? אפשר לשאול אותי ישירות בוואטסאפ.</p>
        <div className="v5-lp-faq-ask">
          <label htmlFor="faq-quick-q" style={{fontSize: '13px', fontWeight: '800', color: 'var(--ink-2)'}}>שאלה מהירה</label>
          <textarea id="faq-quick-q" className="v5-lp-faq-ask__input" rows={2} value={question} onChange={(e) => setQuestion(e.target.value)}></textarea>
          <div className="v5-lp-faq-ask__pills">
            {SUGGESTIONS.map((s) => <button key={s} type="button" className="v5-lp-faq-ask__pill" aria-pressed={question === s} onClick={() => setQuestion(s)}>{s}</button>)}
          </div>
          <a className="v5-btn v5-btn--quiet v5-lp-cta" target="_blank" rel="noopener noreferrer" href={href}>לשלוח בוואטסאפ<span className="v5-sr-only"> (וואטסאפ, נפתח בחלון חדש)</span></a>
        </div>
      </div>

      <div>
        <div className="v5-faq-filters" role="group" aria-label="סינון שאלות">
          {FILTERS.map(([k, label]) => <button key={k} type="button" className="v5-faq-filter" aria-pressed={cat === k} onClick={() => setCat(k)}>{label}</button>)}
        </div>
        <div className="v5-lp-faq2__list">
          {FAQ_ITEMS.map((f) => (
            <details key={f.q} name="faq" style={cat === "all" || f.cat === cat ? undefined : { display: "none" }}>
              <summary><span>{f.q}</span><span className="v5-lp-faq2__t">+</span></summary>
              <div className="v5-lp-faq2__a"><p>{f.a}</p></div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
