"use client";
import { useState } from "react";
import { WORKOUT_ROWS } from "./data";
import { Words } from "./motion";

export function AppPeek() {
  const [tab, setTab] = useState<"workout" | "progress" | "feedback">("workout");
  const [checked, setChecked] = useState<boolean[]>(WORKOUT_ROWS.map((_, i) => i === 0));
  const done = checked.filter(Boolean).length;
  return (
      <section id="sec-app" data-section-key="app" className="v5-lp-section" data-v5-reveal="">
        <header className="v5-lp-head">
          <p className="v5-lp-kicker">אפליקציית הליווי</p>
          <h2 id="txt-app-title" className="v5-lp-h2"><Words>הצצה לאפליקציה</Words></h2>
          <p className="v5-lp-sub">האימון של היום, סרטוני הדגמה, מעקב משקלים והיקפים והודעות ישירות לאור — במקום אחד.</p>
        </header>

        <div className="v5-app-shell">
          <div className="v5-app-tabs" role="tablist">
            {([["workout", "אימון היום"], ["progress", "התקדמות"], ["feedback", "משוב וידאו"]] as const).map(([k, label]) => (
              <button key={k} type="button" className="v5-app-tab" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}</button>
            ))}
          </div>


          <div className={`v5-app-pane${tab === "workout" ? " v5-is-active" : ""}`} id="pane-workout">
            <div>
              <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px'}}>
                <span style={{fontWeight: '800', fontSize: '13.5px', color: 'var(--ink-2)'}}>השבוע שלך</span>
                <span style={{fontSize: '12px', fontWeight: '800', background: 'var(--hi)', padding: '3px 10px', borderRadius: '999px'}}>3 אימונים מתוכננים</span>
              </div>
              <ul className="v5-horizon" aria-label="לוח אימונים שבועי">
                <li><span className="v5-day">א׳</span><span className="v5-mark v5-mark--done">✓</span></li>
                <li><span className="v5-day">ב׳</span><span className="v5-mark v5-mark--rest">·</span></li>
                <li><span className="v5-day">ג׳</span><span className="v5-mark v5-mark--today">היום</span></li>
                <li><span className="v5-day">ד׳</span><span className="v5-mark v5-mark--rest">·</span></li>
                <li><span className="v5-day">ה׳</span><span className="v5-mark v5-mark--planned">C</span></li>
                <li><span className="v5-day">ו׳</span><span className="v5-mark v5-mark--rest">·</span></li>
                <li><span className="v5-day">ש׳</span><span className="v5-mark v5-mark--rest">·</span></li>
              </ul>
            </div>

            <div>
              <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px'}}>
                <span style={{fontWeight: '900', fontSize: '15px'}}>אימון כוח B · פלג גוף תחתון</span>
                <span className="v5-num" style={{fontSize: '13px', fontWeight: '800', color: 'var(--ink-2)'}}>{done}/{WORKOUT_ROWS.length} הושלמו</span>
              </div>
              <div className="v5-bar" style={{marginBottom: '12px'}}><span style={{ width: `${(done / WORKOUT_ROWS.length) * 100}%` }}></span></div>
              <div className="v5-wk-list">
                {WORKOUT_ROWS.map((r, i) => (
                  <button key={r.name} type="button" className="v5-wk-row" aria-pressed={checked[i]} onClick={() => setChecked((c) => c.map((v, j) => (j === i ? !v : v)))}>
                    <span style={{display: 'flex', alignItems: 'center', gap: '11px'}}>
                      <span className="v5-wk-box">{checked[i] ? "✓" : ""}</span>
                      <span><span className="v5-wk-name" style={{display: 'block'}}>{r.name}</span><span className="v5-wk-meta">{r.meta}</span></span>
                    </span>
                    <span style={{fontSize: '12px', fontWeight: '800', color: 'var(--ink-3)'}}>הדגמה ▶</span>
                  </button>
                ))}
              </div>
            </div>
          </div>


          <div className={`v5-app-pane${tab === "progress" ? " v5-is-active" : ""}`} id="pane-progress">
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px'}}>
              <div>
                <div style={{fontWeight: '900', fontSize: '16px'}}>גרף התקדמות משקלים</div>
                <div style={{fontSize: '13px', color: 'var(--ink-3)'}}>סקוואט גובלט · 8 שבועות אחרונים</div>
              </div>
              <span className="v5-num" style={{background: 'var(--hi)', fontWeight: '900', fontSize: '13px', padding: '4px 12px', borderRadius: '999px'}}>8kg → 14kg</span>
            </div>
            <svg viewBox="0 0 360 150" style={{width: '100%', height: 'auto', background: '#f8fbff', borderRadius: '18px', border: '1px solid var(--sky)', padding: '8px'}} aria-label="גרף עלייה במשקלים">
              <line x1="28" y1="30" x2="338" y2="30" stroke="#dce8f8" strokeWidth="1"/>
              <line x1="28" y1="70" x2="338" y2="70" stroke="#dce8f8" strokeWidth="1"/>
              <line x1="28" y1="110" x2="338" y2="110" stroke="#dce8f8" strokeWidth="1"/>
              <path d="M40 110 L135 88 L230 62 L325 32" fill="none" stroke="#141819" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
              <circle cx="40" cy="110" r="6" fill="#c7dcf7" stroke="#141819" strokeWidth="2.5"/>
              <circle cx="135" cy="88" r="6" fill="#c7dcf7" stroke="#141819" strokeWidth="2.5"/>
              <circle cx="230" cy="62" r="6" fill="#c7dcf7" stroke="#141819" strokeWidth="2.5"/>
              <circle cx="325" cy="32" r="8" fill="#d8e95e" stroke="#141819" strokeWidth="2.5"/>
              <text x="40" y="135" textAnchor="middle" fontSize="11" fill="#5d6673">שבוע 1</text>
              <text x="135" y="135" textAnchor="middle" fontSize="11" fill="#5d6673">שבוע 3</text>
              <text x="230" y="135" textAnchor="middle" fontSize="11" fill="#5d6673">שבוע 6</text>
              <text x="325" y="135" textAnchor="middle" fontSize="11" fontWeight="700" fill="#141819">שבוע 8</text>
            </svg>
          </div>


          <div className={`v5-app-pane${tab === "feedback" ? " v5-is-active" : ""}`} id="pane-feedback">
            <div style={{background: '#f8fbff', border: '1px solid var(--sky)', borderRadius: '20px', padding: '16px', display: 'grid', gap: '12px'}}>
              <div style={{display: 'flex', alignItems: 'center', gap: '12px'}}>
                <picture><source type="image/avif" srcSet="/or/lp/v5/about-320.avif" /><img className="v5-or-avatar" src="/or/lp/v5/about-320.jpg" loading="lazy" alt="אור זנדבנק" /></picture>
                <div>
                  <div style={{fontWeight: '900', fontSize: '15px'}}>בדיקת טכניקה בווידאו</div>
                  <div style={{fontSize: '12.5px', color: 'var(--ink-3)'}}>משוב אישי ישירות על הסט שצילמת</div>
                </div>
              </div>
              <div style={{background: 'var(--hi)', borderRadius: '16px', borderStartStartRadius: '4px', padding: '13px 15px', fontSize: '14px', fontWeight: '600', color: 'var(--ink)', lineHeight: '1.55'}}>
                ״שליטה מעולה בירידה! בסט הבא לשמור על המרפקים טיפה יותר צמודים ולעצור לשנייה בתחתית — בשבוע הבא נעלה ל־14 ק״ג 💪״
              </div>
            </div>
          </div>
        </div>
      </section>
  );
}
