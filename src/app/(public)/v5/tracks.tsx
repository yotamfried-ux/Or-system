"use client";
import { useRef, useState } from "react";
import { online as offer } from "@/content/landing-2026-12-12";
import { WA } from "./wa-links";
import { Words } from "./motion";

type Card = {kind:string;title?:string;body?:string};
export function Tracks({cards}:{cards:Card[]}) {
  const online=cards.find(c=>c.kind==="online");
  const personal=cards.find(c=>c.kind==="personal");
  const group=cards.find(c=>c.kind==="group");
  const [flip, setFlip] = useState({ private: false, shared: false });
  const [active, setActive] = useState(0);
  const handoff = useRef(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  function openComparison() {
    dialog.current?.showModal();
    closeButton.current?.focus({preventScroll:true});
  }
  function turn(card:"private"|"shared",open:boolean) {
    setFlip(previous=>({...previous,[card]:open}));
    const root = scroller.current?.querySelector<HTMLElement>(`[data-card="${card}"]`);
    const target = root?.querySelector<HTMLButtonElement>(open ? ".v5-svc-back" : ".v5-svc-more");
    if (!root || !target) return;

    // Visibility changes halfway through the CSS flip. Focusing before the
    // destination is painted is ignored by WebKit. Wait for the real transition,
    // and leave focus alone if the visitor has already moved elsewhere.
    const source = document.activeElement;
    const container = root;
    const next = target;
    const mine = ++handoff.current;
    // Counted in painted frames, not wall-clock time: on a slow phone the first
    // frame after the flip can arrive after any fixed deadline, and keyboard
    // focus would then be lost to the page. Focus must also hold for a few
    // frames, because a repaint can still drop it.
    let frames = 0, held = 0;
    function focusShownSide() {
      if (mine !== handoff.current || !next.isConnected || ++frames > 600) return;
      const active = document.activeElement;
      if (active && active !== document.body && active !== source && active !== next && !container.querySelector("[inert]")?.contains(active)) return;
      if (!next.closest("[inert]") && getComputedStyle(next).visibility === "visible") {
        if (active !== next) next.focus({preventScroll:true});
        held = document.activeElement === next && next.matches(":focus") ? held + 1 : 0;
        if (held > 10) return;
      }
      requestAnimationFrame(focusShownSide);
    }
    requestAnimationFrame(focusShownSide);
  }
  const scroller = useRef<HTMLDivElement>(null);
  const goTo = (i: number) => scroller.current?.querySelectorAll(".v5-svc-card")[i]?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth", inline: "center", block: "nearest" });
  const onScroll = () => {
    const el = scroller.current; if (!el) return;
    const mid = el.getBoundingClientRect().left + el.clientWidth / 2;
    let best = 0, min = Infinity;
    el.querySelectorAll(".v5-svc-card").forEach((c, i) => { const r = c.getBoundingClientRect(); const d = Math.abs(r.left + r.width / 2 - mid); if (d < min) { min = d; best = i; } });
    setActive(best);
  };
  return (
    <>
    <section id="sec-tracks" data-section-key="tracks" className="v5-svc-wrap" data-v5-reveal="">
      <header className="v5-lp-head v5-svc-head" style={{textAlign: 'right', justifyItems: 'start'}}>
        <p className="v5-lp-kicker">מסלולים</p>
        <h2 id="txt-tracks-title" className="v5-lp-h2"><Words>בוחרים מסלול</Words></h2>
        <p className="v5-lp-sub">כל המסלולים מתחילים בשיחת התאמה קצרה בוואטסאפ, כדי לוודא שזה מתאים לך.</p>
      </header>

      <div className="v5-svc-grid v5-stagger" ref={scroller} onScroll={onScroll}>

        {online&&<article className="v5-svc-card v5-svc-card--online" data-card="online">
          <span className="v5-svc-popular">הכי נבחר ★</span>
          <div className="v5-svc-media-box v5-photo-reveal">
            <img loading="lazy" src="/or/lp/v5/online.webp" alt="פינת אימון ביתית: מזרן, משקולות יד, קטלבל וטאבלט עם תוכנית האימון" />
          </div>
          <div className="v5-svc-card-inner-pad">
            <div>
              <div className="v5-svc-top-row">
                <span className="v5-svc-pill v5-svc-pill--lime">ONLINE</span>
                <span className="v5-svc-subtag">גמישות מכל מקום</span>
              </div>
              <h3>{online?.title??"ליווי אונליין"}</h3>
              {online?.body && <p className="v5-svc-desc">{online.body}</p>}
              <ul className="v5-svc-bullets">
                <li><span className="v5-svc-check v5-svc-check--lime">✓</span><span>תוכנית מותאמת אישית באפליקציה</span></li>
                <li><span className="v5-svc-check v5-svc-check--lime">✓</span><span>סרטוני הדגמה + בדיקת טכניקה בווידאו</span></li>
                <li><span className="v5-svc-check v5-svc-check--lime">✓</span><span>מעקב שבועי והתאמות עומסים בוואטסאפ</span></li>
              </ul>
            </div>
            <div className="v5-svc-actions">
              <a className="v5-svc-compare-link" href="/online">מידע על הליווי אונליין</a>
              <button type="button" className="v5-btn v5-btn--quiet v5-svc-compare-link" ref={trigger} aria-haspopup="dialog" onClick={openComparison}>להשוואת Basic ו־Premium</button>
              <a className="v5-btn v5-btn--accent" target="_blank" rel="noopener noreferrer" href={WA.online}>לפרטים ולבדיקת התאמה</a>
            </div>
          </div>
        </article>}


        {personal&&<article className={`v5-svc-card v5-svc-flip${flip.private ? " v5-is-flipped" : ""}`} data-card="private">
          <div className="v5-svc-flip__inner">
            <div className="v5-svc-face v5-svc-face--front" aria-hidden={flip.private} inert={flip.private}>
              <div className="v5-svc-media-box v5-photo-reveal">
                <img loading="lazy" src="/or/lp/v5/private.webp" alt="עמדת אימון אישי: מתקן סקוואט עם מוט, ספסל, משקולות יד ומחברת מאמנת" />
              </div>
              <div className="v5-svc-card-inner-pad">
                <div>
                  <div className="v5-svc-top-row">
                    <span className="v5-svc-pill v5-svc-pill--sky">PRIVATE</span>
                    <span className="v5-svc-subtag">פרונטלי</span>
                  </div>
                  <h3>{personal?.title??"אימונים אישיים"}</h3>
                  {personal?.body && <p className="v5-svc-desc">{personal.body}</p>}
                  <ul className="v5-svc-bullets">
                    <li><span className="v5-svc-check v5-svc-check--sky">✓</span><span>נוכחות מלאה ותיקון טכניקה בזמן אמת</span></li>
                    <li><span className="v5-svc-check v5-svc-check--sky">✓</span><span>בניית ביטחון במכון ובמשקולות חופשיות</span></li>
                    <li><span className="v5-svc-check v5-svc-check--sky">✓</span><span>מסגרת קבועה והתקדמות הדרגתית בטוחה</span></li>
                  </ul>
                </div>
                <div className="v5-svc-actions">
                  <button type="button" className="v5-btn v5-btn--quiet v5-svc-more" tabIndex={0} aria-expanded={flip.private} onClick={() => turn("private", true)}>מה כולל המסלול? ↺</button>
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
                <p className="v5-svc-back-note">מתחילים בשיחת התאמה קצרה בוואטסאפ, כדי לוודא שהמסלול מתאים לך.</p>
              </div>
              <div className="v5-svc-actions">
                <a className="v5-btn v5-btn--accent" target="_blank" rel="noopener noreferrer" href={WA.private}>לפרטים בוואטסאפ</a>
                <button type="button" className="v5-btn v5-btn--quiet v5-svc-back" tabIndex={0} aria-expanded={flip.private} onClick={() => turn("private", false)} style={{background: 'transparent', color: '#fff', borderColor: 'rgba(255,255,255,0.35)'}}>חזרה לכרטיס →</button>
              </div>
            </div>
          </div>
        </article>}


        {group&&<article className={`v5-svc-card v5-svc-flip${flip.shared ? " v5-is-flipped" : ""}`} data-card="shared">
          <div className="v5-svc-flip__inner">
            <div className="v5-svc-face v5-svc-face--front" aria-hidden={flip.shared} inert={flip.shared}>
              <div className="v5-svc-media-box v5-photo-reveal">
                <img loading="lazy" src="/or/lp/v5/shared.webp" alt="שלוש עמדות אימון כוח מסודרות בסטודיו לאימון בקבוצה קטנה" style={{objectPosition: 'center 62%'}} />
              </div>
              <div className="v5-svc-card-inner-pad">
                <div>
                  <div className="v5-svc-top-row">
                    <span className="v5-svc-pill v5-svc-pill--soft">SHARED</span>
                    <span className="v5-svc-subtag">פרונטלי</span>
                  </div>
                  <h3>{group?.title??"אימונים אישיים בקבוצה קטנה"}</h3>
                  {group?.body && <p className="v5-svc-desc">{group.body}</p>}
                  <ul className="v5-svc-bullets">
                    <li><span className="v5-svc-check v5-svc-check--sky">✓</span><span>יחס אישי בקבוצה אינטימית ומדויקת</span></li>
                    <li><span className="v5-svc-check v5-svc-check--sky">✓</span><span>אנרגיה קבוצתית שגורמת להתמיד</span></li>
                    <li><span className="v5-svc-check v5-svc-check--sky">✓</span><span>תוכנית כוח מותאמת לרמה האישית</span></li>
                  </ul>
                </div>
                <div className="v5-svc-actions">
                  <button type="button" className="v5-btn v5-btn--quiet v5-svc-more" tabIndex={0} aria-expanded={flip.shared} onClick={() => turn("shared", true)}>מה כולל המסלול? ↺</button>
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
                <p className="v5-svc-back-note">מתחילים בשיחת התאמה קצרה בוואטסאפ, כדי לוודא שהמסלול מתאים לך.</p>
              </div>
              <div className="v5-svc-actions">
                <a className="v5-btn v5-btn--primary" target="_blank" rel="noopener noreferrer" href={WA.shared}>לפרטים בוואטסאפ</a>
                <button type="button" className="v5-btn v5-btn--quiet v5-svc-back" tabIndex={0} aria-expanded={flip.shared} onClick={() => turn("shared", false)} style={{background: 'transparent'}}>חזרה לכרטיס →</button>
              </div>
            </div>
          </div>
        </article>}
      </div>

      <div className="v5-svc-dots">
        {[online&&"ליווי אונליין",personal&&"אימונים אישיים",group&&"קבוצה קטנה"].filter(Boolean).map((label, i) => (
          <button key={label} type="button" className={`v5-svc-dot${active === i ? " v5-is-active" : ""}`} aria-label={label} aria-current={active === i} onClick={() => goTo(i)}></button>
        ))}
      </div>
    </section>
      {online&&<dialog ref={dialog} className="v5-overlay" aria-labelledby="cmp-title"
        onClose={()=>trigger.current?.focus()}
        onClick={e=>{if(e.target===e.currentTarget) e.currentTarget.close();}}>
    <div className="v5-modal">
      <button type="button" ref={closeButton} className="v5-modal-close" onClick={() => dialog.current?.close()} aria-label="סגירה">✕</button>
      <span className="v5-svc-pill v5-svc-pill--lime">ONLINE</span>
      <h3 id="cmp-title" style={{fontSize: '22px', fontWeight: '900', marginTop: '10px'}}>השוואת Basic ו־Premium</h3>
      <table className="v5-cmp-table">
        <thead>
          <tr><th>מה כלול</th><th>Basic</th><th>Premium</th></tr>
        </thead>
        <tbody>
          {offer.compare.map(([feature,basic,premium])=><tr key={feature}>
            <th scope="row">{feature}</th>
            {[basic,premium].map((value,i)=><td key={i}>
              {value==="✓"||value==="—"?<><span aria-hidden="true">{value}</span><span className="v5-sr-only">{value==="✓"?"כלול":"לא כלול"}</span></>:value}
            </td>)}
          </tr>)}
        </tbody>
      </table>
      <div style={{marginTop: '18px', display: 'flex', gap: '10px', flexWrap: 'wrap'}}>
        <a className="v5-btn v5-btn--accent" style={{flex: '1'}} target="_blank" rel="noopener noreferrer" href={WA.compare}>להתייעצות בוואטסאפ</a>
      </div>
    </div>
      </dialog>}
    </>
  );
}
