import Link from "next/link";
import { LeadForm } from "@/app/(public)/lead-form";
import { Wordmark } from "@/components/ui/brand";
import { Icon } from "@/components/ui/icons";
import { Bidi } from "@/components/ui/bidi";
import "@fontsource-variable/frank-ruhl-libre";
import "@fontsource-variable/rubik";
import "@fontsource/suez-one";
import "@fontsource-variable/assistant";
import "./landing.css";

type Service = { kind: "online" | "personal" | "group"; title: string; body?: string };
type Plan = { code: string; tier: string; title: string; contract_months: number; session_count?: number; renewal: string; freeze_allowed: boolean; response_cadence?: string; price_minor?: number; currency?: string };
type Content = { hero?: { eyebrow?: string; title?: string; subtitle?: string; cta_label?: string }; about?: { title?: string; body?: string; approach?: string }; contact?: { area?: string; hours?: string } };
type Props = { v: "a" | "b" | "c"; c: Content; plans: Plan[]; version: number; services: Service[]; sections: string[] };
const ils = (minor: number, cur = "ILS") => new Intl.NumberFormat("he-IL", { style: "currency", currency: cur, maximumFractionDigits: 0 }).format(minor / 100);
const steps = [["משאירות פרטים", "שם ודרך חזרה. בלי חשבון ובלי שאלון בריאות בשלב הזה."], ["שיחת היכרות", "מדברות על המטרות, על השגרה ועל מה שמתאים לך."], ["מצטרפות לאפליקציה", "הזמנה, פרטים והצהרת בריאות — ותוכנית שנבנית בשבילך."]];
const faq = [["צריך לפתוח חשבון כדי לפנות?", "לא. משאירות שם ודרך חזרה, וזהו. חשבון נפתח רק אם מחליטות להצטרף."], ["צריך למלא הצהרת בריאות כדי לפנות?", "לא. הצהרת הבריאות נחתמת רק בהצטרפות, בתוך האפליקציה, ונשמרת באופן פרטי."]];

function Nav({ c, sections, plans }: Pick<Props, "c" | "sections" | "plans">) {
  return (
    <header className="vl-nav">
      <Link href="/" aria-label="אור · דף הבית" className="vl-nav__brand"><Wordmark size={30} /></Link>
      <nav aria-label="ניווט באתר" className="vl-nav__links">{sections.includes("services") && <a href="#services">שירותים</a>}<a href="#how">איך מתחילות</a>{plans.length > 0 && <a href="#plans">מסלולים</a>}<a href="#contact">שאלות ופנייה</a></nav>
      <div className="vl-nav__actions">
        <Link className="btn btn--sm btn--ghost vl-nav__login" href="/login">כניסה למתאמנות</Link>
        <a className="btn btn--sm btn--sun" href="#contact">{c.hero?.cta_label || "לשיחת היכרות"}</a>
        <details className="lp-menu"><summary className="iconbtn" aria-label="תפריט"><Icon name="list" /></summary>
          <nav aria-label="ניווט באתר (נייד)" className="lp-menu__panel"><a href="#services">שירותים</a><a href="#how">איך מתחילות</a><a href="#plans">מסלולים</a><a href="#contact">שאלות ופנייה</a><Link className="btn btn--quiet" href="/login"><Icon name="user" />כניסה למתאמנות</Link></nav></details>
      </div>
    </header>
  );
}

function PlansTable({ plans }: { plans: Plan[] }) {
  if (!plans.length) return null;
  return (
    <div className="vl-plans-wrap"><div className="vl-plans-scroll" role="region" aria-label="השוואת מסלולים" tabIndex={0}><table className="vl-plans"><caption className="sr-only">השוואת מסלולים</caption>
      <thead><tr><th scope="col"><span className="sr-only">תנאי</span></th>{plans.map((p) => <th key={p.code} scope="col"><Bidi text={p.title} /></th>)}</tr></thead>
      <tbody>
        <tr><th scope="row">התחייבות</th>{plans.map((p) => <td key={p.code}><bdi className="num">{p.contract_months}</bdi> חודשים{p.renewal === "monthly" ? ", ואז חידוש חודשי" : ""}</td>)}</tr>
        <tr><th scope="row">זמן מענה</th>{plans.map((p) => <td key={p.code}>{p.response_cadence ?? "—"}</td>)}</tr>
        <tr><th scope="row">הקפאה</th>{plans.map((p) => <td key={p.code}>{p.freeze_allowed ? "לפי תנאי המסלול" : "ללא"}</td>)}</tr>
        <tr><th scope="row">מחיר</th>{plans.map((p) => <td key={p.code}>{p.price_minor !== undefined ? <bdi className="num">{ils(p.price_minor, p.currency)}</bdi> : "נמסר בשיחת ההיכרות"}</td>)}</tr>
      </tbody></table></div>
      {/* narrow screens: the same terms as one block per plan (the table above is hidden there) */}
      <ul className="vl-plans-cards">{plans.map((p) => <li key={p.code}><h3><Bidi text={p.title} /></h3><dl>
        <div><dt>התחייבות</dt><dd><bdi className="num">{p.contract_months}</bdi> חודשים{p.renewal === "monthly" ? ", ואז חידוש חודשי" : ""}</dd></div>
        <div><dt>זמן מענה</dt><dd>{p.response_cadence ?? "—"}</dd></div>
        <div><dt>הקפאה</dt><dd>{p.freeze_allowed ? "לפי תנאי המסלול" : "ללא"}</dd></div>
        <div><dt>מחיר</dt><dd>{p.price_minor !== undefined ? <bdi className="num">{ils(p.price_minor, p.currency)}</bdi> : "נמסר בשיחת ההיכרות"}</dd></div></dl></li>)}</ul>
      <p className="vl-small">תנאי המסלול המלאים מופיעים בתקנון שנחתם בהצטרפות.</p></div>
  );
}

function Contact({ c, plans }: Pick<Props, "c" | "plans">) {
  return (
    <section className="vl-contact" id="contact" aria-labelledby="vl-ct">
      <div className="vl-contact__copy">
        <h2 id="vl-ct" className="vl-h2">בואי נדבר</h2>
        <p className="vl-lead">ספרי במשפט מה את מחפשת, ואור תחזור אלייך.</p>
        {c.contact?.area && <p className="vl-small"><Icon name="home" size={16} /> {c.contact.area}</p>}
        <div className="vl-faq">{faq.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}<details><summary>מה קורה עם הפרטים שאני משאירה?</summary><p>הם משמשים רק כדי לחזור אלייך לגבי הפנייה. <Link href="/privacy">מדיניות הפרטיות</Link></p></details></div>
      </div>
      <LeadForm plans={plans.map((x) => ({ code: x.code, title: x.title }))} />
    </section>
  );
}

/** Temporary AI-generated image with a visible label (never presented as Or, her studio or clients). */
function Img({ src }: { src: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <><img src={src} alt="" decoding="async" /><figcaption className="tmp-label">תמונה זמנית</figcaption></>;
}

function Foot({ version }: { version: number }) {
  return <footer className="vl-foot"><Wordmark size={22} /><nav aria-label="מידע משפטי" className="row"><Link href="/privacy">פרטיות</Link><Link href="/terms">תנאי שימוש</Link><Link href="/accessibility">נגישות</Link><Link href="/login">כניסה למתאמנות</Link></nav><p className="vl-small">גרסת דף <bdi className="num">{version}</bdi> · סביבת בדיקה, תוכן לדוגמה עד לאישור אור.</p></footer>;
}

/** Product illustration for H-B: the real Today instrument, drawn with clearly labelled example values. */
function ProductShot() {
  const seg = 360 / 7, R = 100, C = 120;
  const st = ["rest", "done", "rest", "today", "rest", "planned", "rest"];
  const arc = (i: number) => { const a0 = (-90 - i * seg - 2) * Math.PI / 180, a1 = (-90 - (i + 1) * seg + 2) * Math.PI / 180; return `M ${C + R * Math.cos(a0)} ${C + R * Math.sin(a0)} A ${R} ${R} 0 0 0 ${C + R * Math.cos(a1)} ${C + R * Math.sin(a1)}`; };
  return (
    <figure className="vlb-shot" aria-label="תצוגת המוצר: מסך היום של מתאמנת, עם נתוני דוגמה">
      <div className="vlb-phone">
        <p className="vlb-phone__k">האימון של היום</p>
        <svg viewBox="0 0 240 240" aria-hidden="true" focusable="false"><circle cx={C} cy={C} r={R - 20} fill="#fffdf8" />{st.map((s, i) => <path key={i} d={arc(i)} className={`vlb-seg is-${s}`} />)}
          <text x={C} y={C + 22} textAnchor="middle" direction="ltr"><tspan className="vlb-num">1</tspan><tspan className="vlb-of">/3</tspan></text></svg>
        <p className="vlb-phone__t">אימון A · רגליים וגב</p>
        <span className="vlb-phone__btn">התחלת אימון</span>
      </div>
      <div className="vlb-card" aria-hidden="true"><b>מאור</b><span>בואי נחליף היום לסקוואט גביע.</span></div>
      <figcaption>תצוגת מוצר · נתוני דוגמה</figcaption>
    </figure>
  );
}

export function LandingAlt(props: Props) {
  const { v, c, plans, version, services, sections } = props;
  const cta = c.hero?.cta_label || "לשיחת היכרות";
  if (v === "a") {
    const svcImg: Record<string, string> = { online: "/temp-imagery/stilllife.jpg", personal: "/temp-imagery/barbell.jpg", group: "/temp-imagery/group.jpg" };
    const tone = ["is-sky", "is-cream", "is-peri"];
    return (
      <div className="vla">
        <Nav c={c} sections={sections} plans={plans} />
        <main id="main">
          <section className="vla-hero" aria-labelledby="vl-hero">
            <figure className="vla-hero__img"><Img src="/temp-imagery/hero-hands.jpg" /></figure>
            <div className="vla-hero__copy">
              {c.hero?.eyebrow && <p className="vla-eyebrow">{c.hero.eyebrow}</p>}
              <h1 id="vl-hero" className="vla-h1">{c.hero?.title}</h1>
              {c.hero?.subtitle && <p className="vl-lead">{c.hero.subtitle}</p>}
              <div className="row" style={{ gap: 12 }}><a className="btn btn--sun vl-cta" href="#contact">{cta}<Icon name="arrow" /></a>{plans.length > 0 && <a className="btn btn--quiet" href="#plans">למסלולים</a>}</div>
              <ul className="vlb-facts"><li>בלי לפתוח חשבון</li><li>בלי שאלון בריאות כדי לפנות</li><li>אור חוזרת אלייך אישית</li></ul>
            </div>
          </section>
          {sections.includes("services") && services.length > 0 && (
            <section className="vla-services" id="services" aria-labelledby="vl-svc">
              <h2 id="vl-svc" className="vl-h2 vla-pad">איך אפשר להתאמן איתי</h2>
              {services.map((s, i) => (
                <article key={s.kind + i} className={`vla-row ${i % 2 ? "is-flip" : ""}`}>
                  <figure className="vla-row__img"><Img src={svcImg[s.kind] ?? "/temp-imagery/studio.jpg"} /></figure>
                  <div className={`vla-row__copy ${tone[i % 3]}`}><span className="vla-row__n num">0{i + 1}</span><h3>{s.title}</h3>{s.body && <p>{s.body}</p>}<a href="#contact" className="vla-link">לשיחת היכרות על {s.title}<Icon name="arrow" size={16} /></a></div>
                </article>
              ))}
            </section>
          )}
          <section className="vla-how vla-pad" id="how" aria-labelledby="vl-how">
            <h2 id="vl-how" className="vl-h2">איך מתחילות</h2>
            <ol className="vla-steps">{steps.map(([t, b], i) => <li key={t}><span className="vla-steps__n num">{i + 1}</span><div><h3>{t}</h3><p>{b}</p></div></li>)}</ol>
          </section>
          {sections.includes("about") && c.about?.body && (
            <section className="vla-about" aria-labelledby="vl-about">
              <figure className="vla-about__img"><Img src="/temp-imagery/floor.jpg" /></figure>
              <div className="vla-about__copy"><h2 id="vl-about" className="vl-h2">{c.about.title || "נעים להכיר"}</h2><p className="vl-lead">{c.about.body}</p>{c.about.approach && <p className="vl-small">{c.about.approach}</p>}</div>
            </section>
          )}
          {plans.length > 0 && (
            <section className="vla-plans vla-pad" id="plans" aria-labelledby="vl-plans">
              <h2 id="vl-plans" className="vl-h2">מסלולים</h2>
              <div className="vla-plans__grid">{plans.map((p, i) => (
                <article key={p.code} className={`vla-plan ${i === plans.length - 1 && plans.length > 1 ? "is-deep" : ""}`}>
                  <h3><Bidi text={p.title} /></h3>
                  <dl><div><dt>התחייבות</dt><dd><bdi className="num">{p.contract_months}</bdi> חודשים{p.renewal === "monthly" ? ", ואז חידוש חודשי" : ""}</dd></div>
                    <div><dt>זמן מענה</dt><dd>{p.response_cadence ?? "—"}</dd></div>
                    <div><dt>הקפאה</dt><dd>{p.freeze_allowed ? "לפי תנאי המסלול" : "ללא"}</dd></div></dl>
                  <p className="vla-plan__price">{p.price_minor !== undefined ? <bdi className="num">{ils(p.price_minor, p.currency)}</bdi> : "המחיר נמסר בשיחת ההיכרות"}</p>
                  <a className="btn vla-plan__btn" href="#contact">שאלה על המסלול</a>
                </article>))}</div>
              <p className="vl-small">תנאי המסלול המלאים מופיעים בתקנון שנחתם בהצטרפות.</p>
            </section>
          )}
          <Contact c={c} plans={plans} />
        </main>
        <Foot version={version} />
      </div>
    );
  }
  if (v === "b") return (
    <div className="vlb">
      <Nav c={c} sections={sections} plans={plans} />
      <main id="main">
        <section className="vlb-hero" aria-labelledby="vl-hero">
          <div className="vlb-hero__copy">
            {c.hero?.eyebrow && <p className="vlb-eyebrow">{c.hero.eyebrow}</p>}
            <h1 id="vl-hero" className="vlb-h1">{c.hero?.title}</h1>
            {c.hero?.subtitle && <p className="vl-lead">{c.hero.subtitle}</p>}
            <div className="row" style={{ gap: 12 }}><a className="btn btn--sun vl-cta" href="#contact">{cta}<Icon name="arrow" /></a>{plans.length > 0 && <a className="btn btn--quiet" href="#plans">למסלולים</a>}</div>
            <ul className="vlb-facts"><li>בלי לפתוח חשבון</li><li>בלי שאלון בריאות כדי לפנות</li><li>אור חוזרת אלייך אישית</li></ul>
          </div>
          <ProductShot />
        </section>
        <section className="vlb-how" id="how" aria-labelledby="vl-how">
          <h2 id="vl-how" className="vl-h2">איך מתחילות</h2>
          <svg className="vlb-how__arc" viewBox="0 0 1000 120" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M30 110 Q500 -40 970 110" /></svg>
          <ol className="vlb-steps">{steps.map(([t, b], i) => <li key={t}><span className="vlb-steps__n num">{i + 1}</span><h3>{t}</h3><p>{b}</p></li>)}</ol>
        </section>
        {sections.includes("services") && services.length > 0 && (
          <section className="vlb-services" id="services" aria-labelledby="vl-svc">
            <h2 id="vl-svc" className="vl-h2">איך אפשר להתאמן איתי</h2>
            <ol className="vlb-svc">{services.map((s, i) => <li key={s.kind + i}><span className="vlb-svc__n num">0{i + 1}</span><h3>{s.title}</h3>{s.body && <p>{s.body}</p>}</li>)}</ol>
          </section>
        )}
        {sections.includes("about") && c.about?.body && <section className="vlb-about" aria-labelledby="vl-about"><h2 id="vl-about" className="vl-h2">{c.about.title || "נעים להכיר"}</h2><p className="vl-lead">{c.about.body}</p>{c.about.approach && <p className="vl-small">{c.about.approach}</p>}</section>}
        {plans.length > 0 && <section className="vlb-plans" id="plans" aria-labelledby="vl-plans"><h2 id="vl-plans" className="vl-h2">מסלולים</h2><PlansTable plans={plans} /></section>}
        <Contact c={c} plans={plans} />
      </main>
      <Foot version={version} />
    </div>
  );
  return (
    <div className="vlc">
      <Nav c={c} sections={sections} plans={plans} />
      <main id="main">
        <section className="vlc-poster is-sky vlc-hero" aria-labelledby="vl-hero">
          <svg className="vlc-blob" viewBox="0 0 200 200" aria-hidden="true" focusable="false"><path d="M100 8c34 0 52 26 70 50s28 58 6 86-58 48-90 46-60-26-72-58S10 70 30 44 66 8 100 8z" /></svg>
          {c.hero?.eyebrow && <p className="vlc-eyebrow">{c.hero.eyebrow}</p>}
          <h1 id="vl-hero" className="vlc-h1">{c.hero?.title}</h1>
          {c.hero?.subtitle && <p className="vl-lead vlc-sub">{c.hero.subtitle}</p>}
          <div className="row"><a className="btn vlc-cta" href="#contact">{cta}<Icon name="arrow" /></a></div>
        </section>
        {sections.includes("services") && services.length > 0 && (
          <section className="vlc-poster is-plum" id="services" aria-labelledby="vl-svc">
            <h2 id="vl-svc" className="vlc-h2">איך אפשר להתאמן איתי</h2>
            <ol className="vlc-list">{services.map((s, i) => <li key={s.kind + i}><h3>{s.title}</h3>{s.body && <p>{s.body}</p>}</li>)}</ol>
          </section>
        )}
        <section className="vlc-poster is-peri" id="how" aria-labelledby="vl-how">
          <h2 id="vl-how" className="vlc-h2">איך מתחילות</h2>
          <ol className="vlc-steps">{steps.map(([t, b], i) => <li key={t}><span className="vlc-steps__n num" aria-hidden="true">{i + 1}</span><h3>{t}</h3><p>{b}</p></li>)}</ol>
        </section>
        <section className="vlc-poster is-cream" aria-labelledby="vl-about">
          {c.about?.body && <div className="vlc-about"><h2 id="vl-about" className="vlc-h2">{c.about.title || "נעים להכיר"}</h2><p className="vl-lead">{c.about.body}</p></div>}
          {plans.length > 0 && <div id="plans"><h2 className="vlc-h3">מסלולים</h2><PlansTable plans={plans} /></div>}
        </section>
        <div className="vlc-poster is-sky"><Contact c={c} plans={plans} /></div>
      </main>
      <Foot version={version} />
    </div>
  );
}
