import type {Content} from "../site";
import {ContactDetails} from "../site";
import type {ReactNode} from "react";
import Link from "next/link";
import { WA } from "./wa-links";
import { INSTAGRAM } from "@/content/business";
import { Words } from "./motion";

/** Client-supplied drafts. Not published until Or approves real quotes (repo rule: no invented testimonials). */
export const TESTIMONIALS_APPROVED = false;


function InstagramLink({className,children}:{className:string;children:ReactNode}) {
  return <a className={className} target="_blank" rel="noopener noreferrer" href={INSTAGRAM.url}>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M16.8 7.2h.01"/></svg>
    <span><span className="v5-sr-only">אינסטגרם: </span>{children}<span className="v5-sr-only"> (נפתח בחלון חדש)</span></span>
  </a>;
}

export function Hero({hero,image,tracks}:{hero:Content["hero"];image?:ReactNode;tracks:boolean}) {
  return (
      <section id="sec-hero" data-section-key="hero" className="v5-lp-hero">
        <div className="v5-lp-hero__stage v5-photo-reveal">
          {image??<picture><source type="image/avif" srcSet="/or/lp/v5/hero-720.avif 720w, /or/lp/v5/hero-1080.avif 1080w, /or/lp/v5/hero-1365.avif 1365w" sizes="(min-width: 760px) 52vw, 100vw" /><img src="/or/lp/v5/hero-1080.jpg" srcSet="/or/lp/v5/hero-720.jpg 720w, /or/lp/v5/hero-1080.jpg 1080w, /or/lp/v5/hero-1365.jpg 1365w" sizes="(min-width: 760px) 52vw, 100vw" fetchPriority="high" alt="אור זנדבנק עם משקולת יד" /></picture>}
          <div className="v5-lp-hero__stage-fade" aria-hidden="true"></div>
          <span className="v5-lp-hero__stage-pill"><span className="v5-lp-eyebrow-dot"></span>{hero?.eyebrow??"אימוני כוח · ליווי פרונטלי ואונליין"}</span>
        </div>

        <div className="v5-lp-hero__copy">
          {/* Or 2026-12-21: no paragraph on the first screen. Yotam 2026-12-30: this headline, with one short line under it. */}
          {/* The headline stays one continuous text node run (deploy smoke checks and search read it verbatim); it animates as a block. */}
          <h1 id="txt-hero-title" className="v5-lp-hero__title">{hero?.title??<>תוכנית שמתאימה את עצמה אלייך ובונה לך <span className="v5-accent">הרגלים שנשארים.</span></>}</h1>
          <p id="txt-hero-subtitle" className="v5-lp-hero__sub">{hero?.subtitle??"אימונים אישיים · קבוצות קטנות · ליווי אונליין"}</p>
          <div className="v5-lp-hero__ctas">
            <a className="v5-btn v5-btn--accent v5-lp-cta" target="_blank" rel="noopener noreferrer" href={WA.general}>
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="v5-wa-icon"><path fill="currentColor" d="M12.04 2a9.9 9.9 0 0 0-8.5 14.98L2 22l5.17-1.5A9.93 9.93 0 1 0 12.04 2Zm0 18.13a8.2 8.2 0 0 1-4.2-1.15l-.3-.18-3.07.9.92-2.99-.2-.31a8.2 8.2 0 1 1 6.85 3.73Zm4.5-6.14c-.25-.12-1.46-.72-1.69-.8-.23-.08-.39-.12-.55.13-.17.24-.64.8-.78.96-.14.17-.29.19-.53.06a6.7 6.7 0 0 1-3.32-2.9c-.25-.43.25-.4.72-1.34.08-.16.04-.3-.02-.43-.06-.12-.55-1.33-.76-1.82-.2-.48-.4-.41-.55-.42h-.47a.9.9 0 0 0-.65.3 2.74 2.74 0 0 0-.86 2.04 4.77 4.77 0 0 0 1 2.53 10.9 10.9 0 0 0 4.18 3.69c1.55.67 2.16.73 2.94.61.47-.07 1.46-.6 1.67-1.17.2-.58.2-1.07.14-1.17-.06-.11-.22-.17-.47-.29Z"/></svg>
              <span id="txt-hero-cta">{hero?.cta_label??<>לבדיקת התאמה בוואטסאפ</>}</span>
            </a>
            {tracks&&<a className="v5-btn v5-btn--ghost-light v5-lp-cta" href="#sec-tracks" data-jump="sec-tracks">
              <span>למסלולי האימון</span>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v16m-7-7 7 7 7-7"/></svg>
            </a>}
          </div>
        </div>
      </section>
  );
}

/** Myth → truth pairs. Or 2026-12-21: only the myth is shown; the truth opens on tap; wording fits women and men. */
const MYTHS = [
  ["״משקולות זה רק בשביל להתנפח.״", "מסת שריר נבנית לאט מאוד. מה שמקבלים בפועל מאימוני כוח זה גוף אסוף וחזק יותר, יציבה טובה יותר והרבה יותר אנרגיה — בלי ״להתנפח״."],
  ["״אני כבר לא בגיל להתחיל.״", "אין גיל מאוחר מדי להתחזק. הגוף מגיב לגירוי נכון בכל שלב — גם אחרי שנים בלי אימונים או כשהלו״ז עמוס, מתחילים בדיוק מהנקודה שבה אתם נמצאים."],
  ["״צריך להכיר את המכון לפני שמתחילים.״", "בשביל זה בדיוק יש ליווי. בונים יחד את הטכניקה ואת הביטחון מהצעד הראשון — בבית או במכון, עם סרטוני הדגמה ובדיקת ביצוע, כדי שלא תרגישו אבודים לרגע."],
] as const;

export function Myths() {
  return (
      <section id="sec-myths" data-section-key="myths" className="v5-lp-myths-dark" data-v5-reveal="">
        <header className="v5-lp-head" style={{textAlign: 'right', justifyItems: 'start', marginBottom: '20px'}}>
          <p className="v5-lp-kicker">טעויות נפוצות</p>
          <h2 id="txt-myths-title" className="v5-lp-h2"><Words>שלושה משפטים ששמעתי על אימוני כוח</Words></h2>
        </header>
        <ol className="v5-lp-myths__list v5-stagger">
          {MYTHS.map(([q, a], i) => (
            <li key={q}>
              <details className="v5-lp-myths__item">
                <summary>
                  <span className="v5-lp-myths__n" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                  <span className="v5-lp-myths__q">{q}</span>
                  <span className="v5-lp-myths__t" aria-hidden="true">+</span>
                </summary>
                <div className="v5-lp-myths__a"><span className="v5-lp-myths__tag">האמת</span><p>{a}</p></div>
              </details>
            </li>
          ))}
        </ol>
      </section>
  );
}

export function About({about,image}:{about:Content["about"];image?:ReactNode}) {
  return (
      <section id="sec-about" data-section-key="about" className="v5-lp-section v5-lp-about-wrap" data-v5-reveal="">
        <div className="v5-lp-about-card">
          <div className="v5-lp-about-hero-media v5-photo-reveal">
            {image??<picture><source type="image/avif" srcSet="/or/lp/v5/about-800.avif 800w, /or/lp/v5/about-1200.avif 1200w, /or/lp/v5/about-1800.avif 1800w" sizes="(min-width: 860px) 50vw, 100vw" /><img src="/or/lp/v5/about-1200.jpg" srcSet="/or/lp/v5/about-800.jpg 800w, /or/lp/v5/about-1200.jpg 1200w, /or/lp/v5/about-1800.jpg 1800w" sizes="(min-width: 860px) 50vw, 100vw" loading="lazy" alt="אור יושבת בחדר הכושר ומחייכת" /></picture>}
            <p className="v5-lp-about2__badge">
              <strong><bdi dir="ltr">10+</bdi></strong>
              <span>שנים של למידה<br />והתנסות באימונים</span>
            </p>
          </div>
          <div className="v5-lp-about-body-pad">
            <div className="v5-lp-about-text">
              <p className="v5-lp-kicker">היכרות</p>
              <h2 id="txt-about-title" className="v5-lp-h2"><Words>{about?.title??<span className="v5-accent-mark">נעים להכיר, אני אור.</span>}</Words></h2>
              <p id="txt-about-body" className="v5-lp-lead">{about?.body??<>אחרי מעל 10 שנים של למידה והתנסות אישית בעולם האימונים, זיקקתי עבורכם את הנוסחה המדויקת והיעילה ביותר. הבסיס פשוט: אני מאמינה שתוכנית אימונים טובה צריכה להתאים לסדר היום שלכם — ולא להפך.</>}</p>
              <p style={{color: 'var(--ink-2)', fontSize: '14.5px'}}>{about?.approach??"יחד נבחר ימים שמתאימים לך, נלמד את התרגילים מהבסיס ונעקוב אחרי ההתקדמות שלך מאימון לאימון."}</p>
              <InstagramLink className="v5-ig">אפשר להכיר אותי גם באינסטגרם</InstagramLink>
            </div>
            <p style={{fontWeight: '900', fontSize: '15px', color: 'var(--ink)', margin: '2px 0 -4px'}}>איך נראה הליווי שלי?</p>
            <ul className="v5-lp-tracks-mini">
              <li>
                <span className="v5-track-num v5-track-num--lime">1</span>
                <span><strong>המסלול הפרונטלי</strong>אימונים פנים אל פנים בליווי אישי, נוכחות מלאה ומסגרת קבועה.</span>
              </li>
              <li>
                <span className="v5-track-num v5-track-num--sky">2</span>
                <span><strong>מסלול האונליין</strong>תוכנית באפליקציה, משוב וידאו על הטכניקה ומעקב שבועי.</span>
              </li>
            </ul>
          </div>
        </div>


        {/* Or 2026-12-21: the two number boxes (+10 / 1:1) are replaced; "10+" stays on the photo badge. */}
        <ul className="v5-principles v5-stagger" aria-label="העקרונות שלי">
          <li><span className="v5-principles__i" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h16M7 20v-5m5 5V9m5 11V4"/></svg></span><span><strong>מתחילים מהבסיס</strong>בלי ניסיון קודם ובלי לחץ</span></li>
          <li><span className="v5-principles__i" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4.5 4.5L19 7"/></svg></span><span><strong>טכניקה לפני משקל</strong>מעלים עומס רק כשהתנועה יושבת</span></li>
          <li><span className="v5-principles__i" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a8.5 8.5 0 0 1-12.6 7.4L3 21l1.6-5.2A8.5 8.5 0 1 1 21 12Z"/></svg></span><span><strong>ליווי צמוד</strong>משוב ומעקב שוטף בוואטסאפ</span></li>
        </ul>
      </section>
  );
}

export function Motivation() {
  return (
      <section className="v5-lp-motiv" aria-label="גישת האימון של אור" data-v5-reveal="">
        <figure className="v5-lp-motiv__photo v5-photo-reveal">
          <picture><source type="image/avif" srcSet="/or/lp/v5/motivation-720.avif 720w, /or/lp/v5/motivation-1080.avif 1080w, /or/lp/v5/motivation-1365.avif 1365w" sizes="(min-width: 760px) 45vw, 100vw" /><img src="/or/lp/v5/motivation-1080.jpg" srcSet="/or/lp/v5/motivation-720.jpg 720w, /or/lp/v5/motivation-1080.jpg 1080w, /or/lp/v5/motivation-1365.jpg 1365w" sizes="(min-width: 760px) 45vw, 100vw" loading="lazy" alt="אור בשחור-לבן ליד מוט עם משקולות בחדר הכושר" /></picture>
        </figure>
        <div className="v5-lp-motiv__text">
          <p className="v5-lp-kicker" style={{color: 'var(--sky)', margin: '0'}}>הגישה שלי</p>
          <h2><Words>אפשר להתחיל <span>מהבסיס.</span></Words></h2>
          <div className="v5-lp-motiv__lead">לומדים לזוז נכון, מתרגלים יחד ומעלים משקל בקצב שמתאים לך.</div>
          <p>כוח זה לא גודל. זה הביטחון להרים, לסחוב, לעלות מדרגות ולהרגיש טוב בגוף שלך — גם בעוד עשרים שנה.</p>
        </div>
      </section>
  );
}

export function Timeline() {
  return (
      <section id="sec-timeline" data-section-key="timeline" className="v5-lp-section" data-v5-reveal="">
        <header className="v5-lp-head">
          <p className="v5-lp-kicker">איך מתחילים</p>
          <h2 id="txt-timeline-title" className="v5-lp-h2"><Words>מה קורה מרגע ששלחת הודעה?</Words></h2>
        </header>
        <div className="v5-tl-grid v5-stagger">
          <div className="v5-tl-step">
            <div className="v5-tl-num" style={{background: 'var(--hi)', color: 'var(--ink)'}}>01</div>
            <div>
              <h3>שיחת התאמה קצרה בוואטסאפ</h3>
              <p>בלי טפסים ובלי לחץ. שולחים מילה אחת, ואני חוזרת אליך עם שאלה או שתיים כדי להבין את הלו״ז והמטרות שלך.</p>
            </div>
          </div>
          <div className="v5-tl-step">
            <div className="v5-tl-num" style={{background: 'var(--sky)', color: 'var(--ink)'}}>02</div>
            <div>
              <h3>בניית תוכנית והיכרות עם הבסיס</h3>
              <p>בוחרים יחד את המסלול הנכון (אונליין או פרונטלי) ומתחילים בתוכנית מותאמת לימים ולציוד שיש לך.</p>
            </div>
          </div>
          <div className="v5-tl-step">
            <div className="v5-tl-num" style={{background: 'var(--primary)', color: 'var(--hi)'}}>03</div>
            <div>
              <h3>מעקב צמוד והתקדמות משבוע לשבוע</h3>
              <p>תיקון טכניקה, התאמת עומסים וליווי שוטף — עד שהאימונים והכוח הופכים לחלק טבעי מהחיים שלך.</p>
            </div>
          </div>
        </div>
      </section>
  );
}

export function Fit() {
  return (
      <section id="sec-fitcheck" data-section-key="fitcheck" className="v5-lp-fit v5-lp-section" data-v5-reveal="">
        <div className="v5-lp-fit__head">
          <p className="v5-lp-kicker">למי זה מתאים</p>
          <h2 id="txt-fitcheck-title" className="v5-lp-h2"><Words>מתאימים לליווי אם:</Words></h2>
          <p className="v5-lp-sub">לא צריך להיות ״בכושר״ כדי להתחיל. צריך רק להחליט שמתחילים.</p>
          <a className="v5-btn v5-btn--primary v5-lp-cta" target="_blank" rel="noopener noreferrer" href={WA.general}>זה מתאים לי — לבדיקת התאמה</a>
        </div>
        <div className="v5-lp-fit__lists">
          <ul className="v5-lp-fit__yes v5-stagger">
            <li><span className="v5-lp-mark v5-lp-mark--yes">✓</span><span>רוצים להתחזק, ולא רק ״לרדת במשקל״</span></li>
            <li><span className="v5-lp-mark v5-lp-mark--yes">✓</span><span>המכון מלחיץ, או שאין מושג מאיפה להתחיל</span></li>
            <li><span className="v5-lp-mark v5-lp-mark--yes">✓</span><span>מתאמנים לבד ולא בטוחים שהטכניקה נכונה</span></li>
            <li><span className="v5-lp-mark v5-lp-mark--yes">✓</span><span>הלו״ז משתנה או עמוס, וצריכים מסגרת שאפשר להתמיד בה בפועל</span></li>
            <li><span className="v5-lp-mark v5-lp-mark--yes">✓</span><span>צריכים גמישות בזמנים ובמקום</span></li>
            <li><span className="v5-lp-mark v5-lp-mark--yes">✓</span><span>רוצים ליווי צמוד, ולא רק קובץ אימונים שנשלח</span></li>
          </ul>
          <div className="v5-lp-fit__no-wrap">
            <h3>פחות מתאימים אם:</h3>
            <ul className="v5-lp-fit__no">
              <li><span className="v5-lp-mark v5-lp-mark--no">✕</span><span>מחפשים ירידה מהירה במשקל או דיאטת בזק</span></li>
              <li><span className="v5-lp-mark v5-lp-mark--no">✕</span><span>רוצים רק קובץ תוכנית, בלי ליווי ובלי משוב</span></li>
              <li><span className="v5-lp-mark v5-lp-mark--no">✕</span><span>מצפים לתוצאות בלי להתמיד כמה חודשים</span></li>
            </ul>
          </div>
        </div>
      </section>
  );
}

export function Closing() {
  return (
      <section id="sec-closing" data-section-key="closing" className="v5-lp-final v5-lp-final--showcase" data-v5-reveal="">
        <figure className="v5-lp-final__portrait v5-photo-reveal">
          <picture><source type="image/avif" srcSet="/or/lp/v5/final-720.avif 720w, /or/lp/v5/final-1080.avif 1080w, /or/lp/v5/final-1365.avif 1365w" sizes="(min-width: 760px) 45vw, 100vw" /><img src="/or/lp/v5/final-1080.jpg" srcSet="/or/lp/v5/final-720.jpg 720w, /or/lp/v5/final-1080.jpg 1080w, /or/lp/v5/final-1365.jpg 1365w" sizes="(min-width: 760px) 45vw, 100vw" loading="lazy" alt="אור מול המראה בחדר הכושר" /></picture>
        </figure>
        <div className="v5-lp-final__content-col">
          <div className="v5-lp-final__copy">
            <h2 id="txt-closing-title" className="v5-lp-h2"><Words>הצעד הראשון הוא <span style={{color: 'var(--hi)'}}>מילה אחת.</span></Words></h2>
            <p id="txt-closing-subtitle" className="v5-lp-final__body">בלי טפסים ובלי התחייבות. שולחים לי "כוח" בוואטסאפ, ואני חוזרת אליכם עם כל הפרטים ושאלה או שתיים כדי להבין מה מתאים לכם.</p>
          </div>
          <div className="v5-lp-chat" role="img" aria-label="דוגמה לשיחה בוואטסאפ עם אור">
            <div className="v5-lp-chat__header">
              <picture><source type="image/avif" srcSet="/or/lp/v5/about-320.avif" /><img className="v5-or-avatar v5-or-avatar--sm" src="/or/lp/v5/about-320.jpg" loading="lazy" alt="אור זנדבנק" /></picture>
              <div>
                <div className="v5-lp-chat__header-name">אור זנדבנק</div>
                <div className="v5-lp-chat__header-sub">זמינה בוואטסאפ לשיחת התאמה</div>
              </div>
            </div>
            <p className="v5-lp-chat__out">כוח</p>
            <p className="v5-lp-chat__in">היי! כיף שכתבתם 🙂 ספרו לי קצת: מאיפה אתם מתחילים, ומה הכי חשוב לכם עכשיו?</p>
          </div>
          <a className="v5-btn v5-btn--accent v5-lp-cta" target="_blank" rel="noopener noreferrer" href={WA.word}>
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="v5-wa-icon"><path fill="currentColor" d="M12.04 2a9.9 9.9 0 0 0-8.5 14.98L2 22l5.17-1.5A9.93 9.93 0 1 0 12.04 2Zm0 18.13a8.2 8.2 0 0 1-4.2-1.15l-.3-.18-3.07.9.92-2.99-.2-.31a8.2 8.2 0 1 1 6.85 3.73Zm4.5-6.14c-.25-.12-1.46-.72-1.69-.8-.23-.08-.39-.12-.55.13-.17.24-.64.8-.78.96-.14.17-.29.19-.53.06a6.7 6.7 0 0 1-3.32-2.9c-.25-.43.25-.4.72-1.34.08-.16.04-.3-.02-.43-.06-.12-.55-1.33-.76-1.82-.2-.48-.4-.41-.55-.42h-.47a.9.9 0 0 0-.65.3 2.74 2.74 0 0 0-.86 2.04 4.77 4.77 0 0 0 1 2.53 10.9 10.9 0 0 0 4.18 3.69c1.55.67 2.16.73 2.94.61.47-.07 1.46-.6 1.67-1.17.2-.58.2-1.07.14-1.17-.06-.11-.22-.17-.47-.29Z"/></svg>
            <span id="txt-closing-cta">שלחו לי 'כוח' בוואטסאפ</span>
          </a>
        </div>
      </section>
  );
}

export function Footer({contact}:{contact:Content["contact"]}) {
  return (
    <footer className="v5-lp-foot">
      <img className="v5-brand-logo-img--foot" src="/or/lp/v5/logo.webp" alt="Or Zandbank" />
      <nav aria-label="מידע משפטי">
        <Link href="/privacy">פרטיות</Link>
        <Link href="/terms">תנאי שימוש</Link>
        <Link href="/accessibility">נגישות</Link>
        <Link href="/login">כניסה לחשבון</Link>
      </nav>
      <ContactDetails contact={contact}/>
      <InstagramLink className="v5-lp-foot__ig"><bdi dir="ltr">@{INSTAGRAM.name}</bdi></InstagramLink>
      <p>וואטסאפ: <a target="_blank" rel="noopener noreferrer" href={WA.general} style={{fontWeight: '800'}}><bdi dir="ltr">050-3501535</bdi></a> · © אור זנדבנק</p>
    </footer>
  );
}


export function Testimonials() {
  if (!TESTIMONIALS_APPROVED) return null;
  return (
      <section id="sec-testimonials" data-section-key="testimonials" className="v5-lp-section" data-v5-reveal="">
        <header className="v5-lp-head">
          <p className="v5-lp-kicker">סיפורי מתאמנות</p>
          <h2 id="txt-testimonials-title" className="v5-lp-h2">מה המתאמנות אומרות</h2>

        </header>
        <div className="v5-quotes-grid">
          <blockquote className="v5-quote-card" style={{margin: '0'}}>
            <span className="v5-quote-stars" style={{background: 'var(--hi)'}}>★★★★★</span>
            <p className="v5-quote-body">״תמיד חששתי מאזור המשקולות החופשיות. עם אור למדתי הכל מהבסיס בלי לחץ, והיום אני נכנסת למכון בביטחון ומרימה משקלים שלא חלמתי עליהם.״</p>
            <footer className="v5-quote-foot"><strong>מתאמנת · ליווי אונליין</strong><span style={{color: 'var(--ink-3)'}}>8 חודשים</span></footer>
          </blockquote>
          <blockquote className="v5-quote-card" style={{margin: '0'}}>
            <span className="v5-quote-stars" style={{background: 'var(--sky)'}}>★★★★★</span>
            <p className="v5-quote-body">״פעם ראשונה שתוכנית אימונים באמת מתאימה לסדר היום שלי. שני אימונים מדויקים בשבוע, היציבה השתפרה ואני מרגישה הרבה יותר חזקה ביומיום.״</p>
            <footer className="v5-quote-foot"><strong>מתאמנת · אימונים אישיים</strong><span style={{color: 'var(--ink-3)'}}>שנה</span></footer>
          </blockquote>
          <blockquote className="v5-quote-card" style={{margin: '0'}}>
            <span className="v5-quote-stars" style={{background: 'var(--hi)'}}>★★★★★</span>
            <p className="v5-quote-body">״הקבוצה הקטנה היא בדיוק מה שהייתי צריכה כדי להתמיד. אור רואה כל תנועה, מתקנת בסבלנות והאנרגיה פשוט גורמת לחכות לאימון.״</p>
            <footer className="v5-quote-foot"><strong>מתאמנת · קבוצה קטנה</strong><span style={{color: 'var(--ink-3)'}}>6 חודשים</span></footer>
          </blockquote>
        </div>
      </section>
  );
}
