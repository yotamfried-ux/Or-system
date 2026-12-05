import type { Metadata } from "next";
import { hiddenRobots } from "@/lib/robots-policy";
import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { Wordmark } from "@/components/ui/brand";
import { Icon } from "@/components/ui/icons";
import { Bidi } from "@/components/ui/bidi";
import { LeadForm } from "./lead-form";
import "./landing.css";
import { variant } from "@/lib/variant";
import { LandingAlt } from "@/components/variants/landing";

type Service = { kind: "online" | "personal" | "group"; title: string; body?: string; visible?: boolean };
type Plan = { code: string; tier: string; title: string; contract_months: number; session_count?: number; renewal: string; freeze_allowed: boolean; response_cadence?: string; note?: string; price_minor?: number; currency?: string };
type Content = {
  hero?: { eyebrow?: string; title?: string; subtitle?: string; cta_label?: string };
  about?: { title?: string; body?: string; approach?: string };
  services?: Service[]; contact?: { phone?: string; email?: string; instagram?: string; area?: string; hours?: string };
  seo?: { title?: string; description?: string }; photos?: { object: string; alt: string; slot: string }[]; sections?: string[];
};
type Page = { published: false } | { published: true; version: number; content: Content; plans: Plan[] };

async function load(): Promise<Page> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("landing_page_v1");
  if (error) throw new Error("landing_unavailable");
  return data as unknown as Page;
}

export async function generateMetadata(): Promise<Metadata> {
  const p = await load().catch(() => ({ published: false }) as Page);
  const index = process.env.LANDING_INDEXING === "on" && p.published;
  if (!p.published) return { title: "אור · אימונים וליווי אישי", robots: hiddenRobots() };
  const title = p.content.seo?.title || "אור · אימונים וליווי אישי";
  const description = p.content.seo?.description || p.content.hero?.subtitle || "";
  const url = process.env.NEXT_PUBLIC_APP_URL ?? "http://127.0.0.1:3000";
  return { title: { absolute: title }, description, alternates: { canonical: url }, openGraph: { title, description, url, locale: "he_IL", type: "website" }, robots: index ? { index, follow: index } : hiddenRobots() };
}

const serviceIcon = { online: "chat", personal: "user", group: "users" } as const;
const tone = ["svc--sky", "svc--lilac", "svc--plain"];
const ils = (minor: number, cur = "ILS") => new Intl.NumberFormat("he-IL", { style: "currency", currency: cur, maximumFractionDigits: minor % 100 ? 2 : 0 }).format(minor / 100);

export default async function Landing() {
  const p = await load();
  if (!p.published) return <Unpublished />;
  const c = p.content;
  const photo = (slot: string) => c.photos?.find((x) => x.slot === slot);
  const hero = photo("hero");
  const services = (c.services ?? []).filter((s) => s.visible !== false);
  const sections = c.sections ?? ["about", "services", "plans", "contact"];
  const v = await variant();
  if (v === "a" || v === "b" || v === "c") return <LandingAlt v={v} c={c} plans={p.plans} version={p.version} services={services} sections={sections} />;
  return (
    <div className="lp">
      <header className="lp-nav">
        <Link href="/" aria-label="אור · דף הבית" className="lp-nav__brand"><Wordmark size={30} /></Link>
        <nav aria-label="ניווט באתר" className="lp-nav__links">
          {sections.includes("services") && <a href="#services">שירותים</a>}
          <a href="#how">איך מתחילות</a>
          {sections.includes("plans") && p.plans.length > 0 && <a href="#plans">מסלולים</a>}
          <a href="#faq">שאלות</a>
        </nav>
        <div className="lp-nav__actions">
          <Link className="btn btn--sm btn--ghost lp-nav__login" href="/login">כניסה</Link>
          <a className="btn btn--sm btn--sun" href="#contact">{c.hero?.cta_label || "לשיחת היכרות"}</a>
          {/* Mobile menu: native disclosure, works without JS. */}
          <details className="lp-menu">
            <summary className="iconbtn" aria-label="תפריט"><Icon name="list" /></summary>
            <nav aria-label="ניווט באתר (נייד)" className="lp-menu__panel">
              {sections.includes("services") && <a href="#services">שירותים</a>}
              <a href="#how">איך מתחילות</a>
              {sections.includes("plans") && p.plans.length > 0 && <a href="#plans">מסלולים</a>}
              <a href="#faq">שאלות</a>
              <Link className="btn btn--quiet" href="/login"><Icon name="user" />כניסה</Link>
            </nav>
          </details>
        </div>
      </header>

      <main id="main">
        <section className="lp-hero" aria-labelledby="hero-t">
          <div className="lp-hero__copy">
            {c.hero?.eyebrow && <p className="lp-eyebrow">{c.hero.eyebrow}</p>}
            <h1 id="hero-t" className="lp-hero__title">{c.hero?.title}</h1>
            {c.hero?.subtitle && <p className="lp-hero__sub">{c.hero.subtitle}</p>}
            <div className="row" style={{ gap: 12 }}>
              <a className="btn btn--sun lp-cta" href="#contact">{c.hero?.cta_label || "לשיחת היכרות"}<Icon name="arrow" /></a>
              {p.plans.length > 0 && <a className="btn btn--quiet" href="#plans">למסלולים</a>}
            </div>
            <ul className="lp-facts" aria-label="מה חשוב לדעת">
              <li><Icon name="check" size={18} />בלי לפתוח חשבון</li>
              <li><Icon name="check" size={18} />בלי שאלון בריאות כדי לפנות</li>
              <li><Icon name="check" size={18} />אור חוזרת אלייך אישית</li>
            </ul>
          </div>
          <div className="lp-hero__art" aria-hidden={hero ? undefined : true}>
            {/* Every arc sits fully inside the viewBox (no cropped edges). */}
            <svg className="lp-arcs" viewBox="0 0 560 560" aria-hidden="true" focusable="false">
              <circle cx="280" cy="296" r="244" fill="none" stroke="var(--sky-2)" strokeWidth="1.5" />
              <circle cx="280" cy="296" r="196" fill="none" stroke="var(--lilac-2)" strokeWidth="1.5" />
              <path d="M94 296a186 186 0 0 1 372 0z" fill="var(--sun)" />
              <path d="M24 296h512" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" />
            </svg>
            {hero ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="lp-photo" src={`/api/v1/landing/media/${hero.object.split("/")[1]}`} alt={hero.alt} />
            ) : (
              <div className="lp-photo lp-photo--slot"><span>מקום לתמונה של אור<br /><small>תעלה מההגדרות לאחר אישור</small></span></div>
            )}
          </div>
        </section>

        {sections.includes("about") && (c.about?.body || c.about?.title) && (
          <section className="lp-section lp-about" aria-labelledby="about-t">
            <h2 id="about-t" className="lp-h2">{c.about?.title || "נעים להכיר"}</h2>
            <div className="lp-about__body">
              {c.about?.body && <p className="lp-lead">{c.about.body}</p>}
              {c.about?.approach && <p className="muted">{c.about.approach}</p>}
            </div>
          </section>
        )}

        {sections.includes("services") && services.length > 0 && (
          <section className="lp-section lp-band lp-band--sky" id="services" aria-labelledby="svc-t">
            <h2 id="svc-t" className="lp-h2">איך אפשר להתאמן איתי</h2>
            <div className="lp-services">
              {services.map((s, i) => (
                <article key={s.kind + i} className={`svc ${tone[i % 3]}`}>
                  <span className="svc__icon"><Icon name={serviceIcon[s.kind]} size={24} /></span>
                  <h3>{s.title}</h3>
                  {s.body && <p>{s.body}</p>}
                </article>
              ))}
            </div>
          </section>
        )}

        <section className="lp-section" id="how" aria-labelledby="how-t">
          <h2 id="how-t" className="lp-h2">איך מתחילות</h2>
          <ol className="lp-steps">
            <li><span className="lp-steps__n">1</span><h3>משאירות פרטים</h3><p>שם ודרך חזרה. אין צורך בחשבון ואין שאלון בריאות בשלב הזה.</p></li>
            <li><span className="lp-steps__n">2</span><h3>שיחת היכרות</h3><p>מדברות על המטרות, על השגרה ועל מה שמתאים לך.</p></li>
            <li><span className="lp-steps__n">3</span><h3>מצטרפות לאפליקציה</h3><p>אחרי ההחלטה תקבלי הזמנה, תמלאי פרטים והצהרת בריאות, ותוכנית תיבנה בשבילך.</p></li>
          </ol>
        </section>

        {sections.includes("plans") && p.plans.length > 0 && (
          <section className="lp-section lp-band lp-band--plum" id="plans" aria-labelledby="plans-t">
            <h2 id="plans-t" className="lp-h2">מסלולים</h2>
            <div className="lp-plans">
              {p.plans.map((pl, i) => (
                <article key={pl.code} className={`plan ${i === p.plans.length - 1 && p.plans.length > 1 ? "plan--deep" : ""}`}>
                  <h3><Bidi text={pl.title} /></h3>
                  <ul className="plan__terms">
                    <li><Icon name="calendar" size={18} />התחייבות ל-<bdi className="num">{pl.contract_months}</bdi> חודשים{pl.renewal === "monthly" ? ", ואחר כך חידוש חודשי" : ""}</li>
                    {pl.session_count ? <li><Icon name="dumbbell" size={18} /><bdi className="num">{pl.session_count}</bdi> מפגשים</li> : null}
                    {pl.response_cadence && <li><Icon name="chat" size={18} />{pl.response_cadence}</li>}
                    <li><Icon name="clock" size={18} />{pl.freeze_allowed ? "אפשר להקפיא לפי תנאי המסלול" : "ללא הקפאה"}</li>
                  </ul>
                  {pl.note && <p className="plan__note">{pl.note}</p>}
                  <p className="plan__price">{pl.price_minor !== undefined ? <span className="num">{ils(pl.price_minor, pl.currency)}</span> : "המחיר נמסר בשיחת ההיכרות"}</p>
                  <a className="btn" href={`#contact`} data-plan={pl.code}>שאלה על המסלול</a>
                </article>
              ))}
            </div>
            <p className="meta" style={{ marginTop: 12 }}>תנאי המסלול המלאים מופיעים בתקנון שנחתם בהצטרפות.</p>
          </section>
        )}

        {sections.includes("contact") && (
          <section className="lp-section lp-contact" id="contact" aria-labelledby="ct-t">
            <div className="stack">
              <h2 id="ct-t" className="lp-h2">בואי נדבר</h2>
              <p className="lp-lead">ספרי במשפט מה את מחפשת, ואור תחזור אלייך.</p>
              <ul className="lp-contact__alt">
                {c.contact?.instagram && <li><Icon name="globe" size={18} />אינסטגרם: <a href={`https://www.instagram.com/${c.contact.instagram}/`} rel="noopener noreferrer"><bdi>@{c.contact.instagram}</bdi></a></li>}
                {c.contact?.area && <li><Icon name="home" size={18} />{c.contact.area}</li>}
                {c.contact?.hours && <li><Icon name="clock" size={18} />{c.contact.hours}</li>}
              </ul>
              <div id="faq" className="lp-faq-wrap">
                <h3 className="lp-h3">שאלות שעולות לפני שפונים</h3>
                <div className="lp-faq">
                <details><summary>צריך לפתוח חשבון כדי לפנות?</summary><p>לא. משאירות שם ודרך חזרה, וזהו. חשבון נפתח רק אם מחליטות להצטרף.</p></details>
                <details><summary>צריך למלא הצהרת בריאות כדי לפנות?</summary><p>לא. הצהרת הבריאות נחתמת רק בהצטרפות, בתוך האפליקציה, ונשמרת באופן פרטי.</p></details>
                <details><summary>מה קורה עם הפרטים שאני משאירה?</summary><p>הם משמשים רק כדי לחזור אלייך לגבי הפנייה, ולא נשלחים אלייך דיוורים שיווקיים. <Link href="/privacy">מדיניות הפרטיות</Link></p></details>
              </div>
              </div>
            </div>
            <LeadForm plans={p.plans.map((x) => ({ code: x.code, title: x.title }))} />
          </section>
        )}
      </main>

      <footer className="lp-foot">
        <Wordmark size={22} />
        <nav aria-label="מידע משפטי" className="row"><Link href="/privacy">פרטיות</Link><Link href="/terms">תנאי שימוש</Link><Link href="/accessibility">נגישות</Link><Link href="/login">כניסה</Link></nav>
        <p className="meta">גרסת דף <bdi className="num">{p.version}</bdi> · סביבת בדיקה, תוכן לדוגמה עד לאישור אור.</p>
      </footer>
    </div>
  );
}

function Unpublished() {
  return (
    <main id="main" className="lp-unpub">
      <Wordmark size={40} />
      <h1 className="display">הדף עוד לא פורסם</h1>
      <p className="muted">אם את מתאמנת קיימת, אפשר להיכנס לחשבון.</p>
      <Link className="btn btn--primary" href="/login">כניסה</Link>
    </main>
  );
}
