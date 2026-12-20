"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { WA } from "./wa-links";

export function Tracks() {
  const [flip, setFlip] = useState({ private: false, shared: false });
  const [active, setActive] = useState(0);
  const [compare, setCompare] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const goTo = (i: number) => scroller.current?.querySelectorAll(".v5-svc-card")[i]?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  const onScroll = () => {
    const el = scroller.current; if (!el) return;
    const mid = el.getBoundingClientRect().left + el.clientWidth / 2;
    let best = 0, min = Infinity;
    el.querySelectorAll(".v5-svc-card").forEach((c, i) => { const r = c.getBoundingClientRect(); const d = Math.abs(r.left + r.width / 2 - mid); if (d < min) { min = d; best = i; } });
    setActive(best);
  };
  useEffect(() => {
    if (!compare) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setCompare(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [compare]);
  return (
    <>
    <section id="sec-tracks" data-section-key="tracks" className="v5-svc-wrap" data-v5-reveal="">
      <header className="v5-lp-head" style={{textAlign: 'right', justifyItems: 'start', marginBottom: '14px'}}>
        <p className="v5-lp-kicker">מסלולים</p>
        <h2 id="txt-tracks-title" className="v5-lp-h2">בוחרים מסלול</h2>
        <p className="v5-lp-sub">כל המסלולים מתחילים בשיחת התאמה קצרה בוואטסאפ, כדי לוודא שזה מתאים לך.</p>
      </header>

      <div className="v5-svc-grid" ref={scroller} onScroll={onScroll}>
        
        <article className="v5-svc-card v5-svc-card--online" data-card="online">
          <span className="v5-svc-popular">הכי נבחר ★</span>
          <div className="v5-svc-media-box v5-photo-reveal">
            <img src="/or/lp/v5/online.webp" alt="אור עם משקולות יד מול המראה — ליווי אונליין" />
          </div>
          <div className="v5-svc-card-inner-pad">
            <div>
              <div className="v5-svc-top-row">
                <span className="v5-svc-pill v5-svc-pill--lime">ONLINE</span>
                <span className="v5-svc-subtag">גמישות מכל מקום</span>
              </div>
              <h3>ליווי אונליין</h3>
              <p className="v5-svc-desc">תוכנית אימונים אישית באפליקציה, בדיקת וידאו וליווי שוטף למי שרוצה סדר, התקדמות וגמישות מכל מקום.</p>
              <ul className="v5-svc-bullets">
                <li><span className="v5-svc-check v5-svc-check--lime">✓</span><span>תוכנית מותאמת אישית באפליקציה</span></li>
                <li><span className="v5-svc-check v5-svc-check--lime">✓</span><span>סרטוני הדגמה + בדיקת טכניקה בווידאו</span></li>
                <li><span className="v5-svc-check v5-svc-check--lime">✓</span><span>מעקב שבועי והתאמות עומסים בוואטסאפ</span></li>
              </ul>
            </div>
            <div className="v5-svc-actions">
              <button type="button" className="v5-svc-compare-link" onClick={() => setCompare(true)}>להשוואת Basic ו־Premium</button>
              <a className="v5-btn v5-btn--accent" target="_blank" rel="noopener noreferrer" href={WA.online}>לפרטים ולבדיקת התאמה</a>
            </div>
          </div>
        </article>

        
        <article className={`v5-svc-card v5-svc-flip${flip.private ? " v5-is-flipped" : ""}`} data-card="private">
          <div className="v5-svc-flip__inner">
            <div className="v5-svc-face v5-svc-face--front" aria-hidden={flip.private} inert={flip.private}>
              <div className="v5-svc-media-box v5-photo-reveal">
                <img src="/or/lp/v5/private.webp" alt="אור זנדבנק — אימונים אישיים פרונטליים" />
              </div>
              <div className="v5-svc-card-inner-pad">
                <div>
                  <div className="v5-svc-top-row">
                    <span className="v5-svc-pill v5-svc-pill--sky">PRIVATE</span>
                    <span className="v5-svc-subtag">פרונטלי</span>
                  </div>
                  <h3>אימונים אישיים</h3>
                  <p className="v5-svc-desc">עבודה צמודה אחד-על-אחד עם תשומת לב לטכניקה ולהתקדמות.</p>
                  <ul className="v5-svc-bullets">
                    <li><span className="v5-svc-check v5-svc-check--sky">✓</span><span>נוכחות מלאה ותיקון טכניקה בזמן אמת</span></li>
                    <li><span className="v5-svc-check v5-svc-check--sky">✓</span><span>בניית ביטחון במכון ובמשקולות חופשיות</span></li>
                    <li><span className="v5-svc-check v5-svc-check--sky">✓</span><span>מסגרת קבועה והתקדמות הדרגתית בטוחה</span></li>
                  </ul>
                </div>
                <div className="v5-svc-actions">
                  <button type="button" className="v5-btn v5-btn--quiet v5-svc-more" aria-expanded={flip.private} onClick={() => setFlip((f) => ({ ...f, private: true }))}>מה כולל המסלול? ↺</button>
                  <a className="v5-btn v5-btn--primary" target="_blank" rel="noopener noreferrer" href={WA.private}>לפרטים ולבדיקת התאמה</a>
                </div>
              </div>
            </div>
            <div className="v5-svc-face v5-svc-face--back" aria-hidden={!flip.private} inert={!flip.private}>
              <div>
                <div className="v5-svc-top-row">
                  <span className="v5-svc-pill v5-svc-pill--dark">PRIVATE</span>
                  <span style={{fontSize: '12.5px', color: '#cbd5e1', fontWeight: '700'}}>אימונים אישיים</span>
                </div>
                <h4>מה כולל המסלול?</h4>
                <ul className="v5-svc-bullets" style={{color: '#e5ebf2'}}>
                  <li><span className="v5-svc-check v5-svc-check--dark">✓</span><span><strong>תכנית אימונים אישית:</strong> המותאמת למטרות שלכם</span></li>
                  <li><span className="v5-svc-check v5-svc-check--dark">✓</span><span><strong>דיוק והכוונה:</strong> לימוד טכניקה מתקדמת</span></li>
                  <li><span className="v5-svc-check v5-svc-check--dark">✓</span><span><strong>מעטפת מלאה:</strong> מעקב מדדים חודשי וזמינות שוטפת</span></li>
                </ul>
              </div>
              <div className="v5-svc-actions">
                <a className="v5-btn v5-btn--accent" target="_blank" rel="noopener noreferrer" href={WA.private}>לפרטים בוואטסאפ</a>
                <button type="button" className="v5-btn v5-btn--quiet v5-svc-back" aria-expanded={flip.private} onClick={() => setFlip((f) => ({ ...f, private: false }))} style={{background: 'transparent', color: '#fff', borderColor: 'rgba(255,255,255,0.35)'}}>חזרה לכרטיס →</button>
              </div>
            </div>
          </div>
        </article>

        
        <article className={`v5-svc-card v5-svc-flip${flip.shared ? " v5-is-flipped" : ""}`} data-card="shared">
          <div className="v5-svc-flip__inner">
            <div className="v5-svc-face v5-svc-face--front" aria-hidden={flip.shared} inert={flip.shared}>
              <div className="v5-svc-media-box v5-photo-reveal">
                <img src="/or/lp/v5/shared.webp" alt="שלוש עמדות אימון כוח מסודרות בסטודיו לאימון בקבוצה קטנה" style={{objectPosition: 'center 62%'}} />
              </div>
              <div className="v5-svc-card-inner-pad">
                <div>
                  <div className="v5-svc-top-row">
                    <span className="v5-svc-pill v5-svc-pill--soft">SHARED</span>
                    <span className="v5-svc-subtag">פרונטלי</span>
                  </div>
                  <h3>אימונים אישיים בקבוצה קטנה</h3>
                  <p className="v5-svc-desc">קבוצות קטנות וממוקדות לכוח ולכושר, עם ליווי צמוד ובזמנים קבועים.</p>
                  <ul className="v5-svc-bullets">
                    <li><span className="v5-svc-check v5-svc-check--sky">✓</span><span>יחס אישי בקבוצה אינטימית ומדויקת</span></li>
                    <li><span className="v5-svc-check v5-svc-check--sky">✓</span><span>אנרגיה קבוצתית שגורמת להתמיד</span></li>
                    <li><span className="v5-svc-check v5-svc-check--sky">✓</span><span>תוכנית כוח מותאמת לרמה של כל משתתפת</span></li>
                  </ul>
                </div>
                <div className="v5-svc-actions">
                  <button type="button" className="v5-btn v5-btn--quiet v5-svc-more" aria-expanded={flip.shared} onClick={() => setFlip((f) => ({ ...f, shared: true }))}>מה כולל המסלול? ↺</button>
                  <a className="v5-btn v5-btn--primary" target="_blank" rel="noopener noreferrer" href={WA.shared}>לפרטים ולבדיקת התאמה</a>
                </div>
              </div>
            </div>
            <div className="v5-svc-face v5-svc-face--back" aria-hidden={!flip.shared} inert={!flip.shared}>
              <div>
                <div className="v5-svc-top-row">
                  <span className="v5-svc-pill" style={{background: 'var(--primary)', color: 'var(--hi)'}}>SHARED</span>
                  <span style={{fontSize: '12.5px', fontWeight: '800'}}>קבוצה קטנה</span>
                </div>
                <h4>מה כולל המסלול?</h4>
                <ul className="v5-svc-bullets">
                  <li><span className="v5-svc-check" style={{background: 'rgba(20,24,25,0.12)'}}>✓</span><span><strong>מסגרת אינטימית:</strong> עבודה במסגרת קטנה ומדויקת</span></li>
                  <li><span className="v5-svc-check" style={{background: 'rgba(20,24,25,0.12)'}}>✓</span><span><strong>יחס אישי:</strong> דיוק טכניקה והתאמת עומסים</span></li>
                  <li><span className="v5-svc-check" style={{background: 'rgba(20,24,25,0.12)'}}>✓</span><span><strong>מחויבות ותוצאות:</strong> קצב עבודה שמקדם אתכם</span></li>
                </ul>
              </div>
              <div className="v5-svc-actions">
                <a className="v5-btn v5-btn--primary" target="_blank" rel="noopener noreferrer" href={WA.shared}>לפרטים בוואטסאפ</a>
                <button type="button" className="v5-btn v5-btn--quiet v5-svc-back" aria-expanded={flip.shared} onClick={() => setFlip((f) => ({ ...f, shared: false }))} style={{background: 'transparent'}}>חזרה לכרטיס →</button>
              </div>
            </div>
          </div>
        </article>
      </div>

      <div className="v5-svc-dots">
        {["ליווי אונליין", "אימונים אישיים", "קבוצה קטנה"].map((label, i) => (
          <button key={label} type="button" className={`v5-svc-dot${active === i ? " v5-is-active" : ""}`} aria-label={label} aria-current={active === i} onClick={() => goTo(i)}></button>
        ))}
      </div>
    </section>
      {compare && createPortal(
        <div className="v5-root v5-root--portal">
          <div className="v5-overlay v5-is-open" onClick={(e) => { if (e.target === e.currentTarget) setCompare(false); }}>
    <div className="v5-modal" role="dialog" aria-modal="true" aria-labelledby="cmp-title">
      <button type="button" className="v5-modal-close" onClick={() => setCompare(false)} aria-label="סגירה">✕</button>
      <span className="v5-svc-pill v5-svc-pill--lime">ONLINE</span>
      <h3 id="cmp-title" style={{fontSize: '22px', fontWeight: '900', marginTop: '10px'}}>השוואת Basic ו־Premium</h3>
      <table className="v5-cmp-table">
        <thead>
          <tr><th>מה כלול</th><th>Basic</th><th>Premium</th></tr>
        </thead>
        <tbody>
          <tr><th>תוכנית אישית באפליקציה</th><td>✓</td><td>✓</td></tr>
          <tr><th>סרטוני הדגמה ומעקב משקלים</th><td>✓</td><td>✓</td></tr>
          <tr><th>התאמת תוכנית ועומסים</th><td>דו-שבועי</td><td>שבועי</td></tr>
          <tr><th>בדיקת טכניקה בווידאו</th><td>מוגבל</td><td>ללא הגבלה</td></tr>
          <tr><th>זמינות שוטפת בוואטסאפ</th><td>צ׳ק-אין</td><td>שוטף וצמוד</td></tr>
        </tbody>
      </table>
      <div style={{marginTop: '18px', display: 'flex', gap: '10px', flexWrap: 'wrap'}}>
        <a className="v5-btn v5-btn--accent" style={{flex: '1'}} target="_blank" rel="noopener noreferrer" href={WA.compare}>להתייעצות בוואטסאפ</a>
      </div>
    </div>
          </div>
        </div>, document.body)}
    </>
  );
}
