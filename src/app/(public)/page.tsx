import type { Metadata } from "next";
import type { ReactNode } from "react";
import { hiddenRobots } from "@/lib/robots-policy";
import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { Wordmark } from "@/components/ui/brand";
import { Icon } from "@/components/ui/icons";
import { Bidi } from "@/components/ui/bidi";
import { LeadForm } from "./lead-form";
import { Reveal } from "./reveal";
import { PlansCarousel } from "./plans-carousel";
import "./landing.css";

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
// Temporary imagery from the earlier design rounds (Or asked to keep it): no faces, always labelled, replaced by her own photos.
const svcImg: Record<Service["kind"], string> = { online: "/temp-imagery/stilllife.jpg", personal: "/temp-imagery/barbell.jpg", group: "/temp-imagery/group.jpg" };
const ils = (minor: number, cur = "ILS") => new Intl.NumberFormat("he-IL", { style: "currency", currency: cur, maximumFractionDigits: minor % 100 ? 2 : 0 }).format(minor / 100);

function TempImg({ src, className = "" }: { src: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <figure className={`lp-img ${className}`}><img src={src} alt="" decoding="async" loading="lazy" /><figcaption className="tmp-label">תמונה זמנית</figcaption></figure>;
}

const faq: [string, ReactNode][] = [
  ["צריך לפתוח חשבון כדי לפנות?", "לא. משאירים שם ודרך חזרה, וזהו. חשבון נפתח רק אם מחליטים להצטרף."],
  ["צריך למלא הצהרת בריאות כדי לפנות?", "לא. הצהרת הבריאות נחתמת רק בהצטרפות, בתוך האפליקציה, ונשמרת באופן פרטי."],
  ["אני מתחיל/ה מאפס. זה מתאים לי?", "שיחת ההיכרות נועדה בדיוק לזה: מבינים יחד מאיפה מתחילים, ומה מתאים לך. [נוסח לאישור אור]"],
  ["מה ההבדל בין ליווי אונליין לאימון אישי?", "בליווי אונליין מקבלים תוכנית אימונים אישית באפליקציה, מעקב קבוע ותקשורת ישירה. אימון אישי הוא מפגש בסטודיו, אחד על אחד. אפשר גם לשלב."],
  ["מה מקבלים באפליקציה?", "את האימון של היום עם הסבר לכל תרגיל, לוח שנה, מעקב התקדמות (משקל והיקפים) והודעות ישירות לאור."],
  ["כמה זה עולה?", "המחיר תלוי במסלול. כשהמחיר מוצג, הוא מופיע בכרטיס המסלול; אחרת הוא נמסר בשיחת ההיכרות."],
  ["אפשר להקפיא או לעצור?", "תנאי ההקפאה מופיעים בכל מסלול, והתנאים המלאים בתקנון שנחתם בהצטרפות."],
  ["מה קורה עם הפרטים שאני משאיר/ה?", <>הם משמשים רק כדי לחזור אליך לגבי הפנייה, ולא נשלחים דיוורים שיווקיים. <Link href="/privacy">מדיניות הפרטיות</Link></>],
];

export default async function Landing() {
  const p = await load();
  if (!p.published) return <Unpublished />;
  const c = p.content;
  const photo = (slot: string) => c.photos?.find((x) => x.slot === slot);
  const hero = photo("hero");
  const services = (c.services ?? []).filter((s) => s.visible !== false);
  const sections = c.sections ?? ["about", "services", "plans", "contact"];
  const cta = c.hero?.cta_label || "לשיחת היכרות";
  const showPlans = sections.includes("plans") && p.plans.length > 0;
  const links = <>
    {sections.includes("about") && <a href="#about">היכרות</a>}
    {sections.includes("services") && <a href="#services">אימונים</a>}
    <a href="#how">איך מתחילים</a>
    {showPlans && <a href="#plans">מסלולים</a>}
    <a href="#faq">שאלות</a>
  </>;
  return (
    <div className="lp">
      <Reveal />
      {/* Floating pill header (jngle): brand, sections, client login and the intro-call CTA — always within reach. */}
      <header className="lp-pill">
        <Link href="/" aria-label="אור · דף הבית" className="lp-pill__brand"><Wordmark size={26} /></Link>
        <nav aria-label="ניווט באתר" className="lp-pill__links">{links}</nav>
        <div className="lp-pill__actions">
          <Link className="btn btn--sm btn--quiet lp-pill__login" href="/login"><Icon name="user" size={18} />כניסת מתאמנים</Link>
          <a className="btn btn--sm btn--primary" href="#contact">{cta}</a>
          <details className="lp-menu">
            <summary className="iconbtn" aria-label="תפריט"><Icon name="list" /></summary>
            <nav aria-label="ניווט באתר (נייד)" className="lp-menu__panel">{links}<Link className="btn btn--quiet" href="/login"><Icon name="user" />כניסת מתאמנים</Link></nav>
          </details>
        </div>
      </header>

      <main id="main">
        {/* 1 · Hero: Momentus 7/5 split (copy column + image/note card). Or's own photo replaces the temporary one. */}
        <section className="lp-hero" aria-labelledby="hero-t">
          <div className="lp-hero__split">
            <div className="lp-hero__copy">
              {c.hero?.eyebrow && <p className="lp-eyebrow lp-enter">{c.hero.eyebrow}</p>}
              <h1 id="hero-t" className="lp-hero__title lp-enter" style={{ animationDelay: "80ms" }}>{c.hero?.title}</h1>
              {c.hero?.subtitle && <p className="lp-hero__sub lp-enter" style={{ animationDelay: "160ms" }}>{c.hero.subtitle}</p>}
              <div className="lp-hero__ctas lp-enter" style={{ animationDelay: "240ms" }}>
                <a className="btn lp-cta btn--primary" href="#contact">{cta}<Icon name="arrow" /></a>
                {showPlans && <a className="btn lp-cta btn--quiet" href="#plans">למסלולים</a>}
              </div>
            </div>
            <div className="lp-hero__media-col">
              <figure className="lp-hero__media">
                {hero
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={`/api/v1/landing/media/${hero.object.split("/")[1]}`} alt={hero.alt} />
                  : <picture><source srcSet="/or/hero-squat.webp" type="image/webp" /><img src="/or/hero-squat.jpg" alt="אור באימון סקוואט עם מוט" width={1066} height={1600} fetchPriority="high" /></picture>}
              </figure>
              <div className="lp-hero__note">
                <span className="lp-eyebrow lp-hero__note-tag">ליווי מותאם אישית</span>
                <p className="lp-hero__note-title">כוח, עקביות וליווי צמוד</p>
                <p className="lp-hero__note-body">תוכנית אימונים באפליקציה, מעקב אחרי טכניקה והתקדמות, והתאמה מלאה לשגרה שלך.</p>
              </div>
            </div>
          </div>
        </section>

        {/* 2 · About: statement + scattered photos (Momentus), then the approach. */}
        {sections.includes("about") && (c.about?.body || c.about?.title) && (
          <section className="lp-section lp-about" id="about" aria-labelledby="about-t">
            <div className="lp-about__text" data-reveal>
              <p className="lp-kicker">היכרות</p>
              <h2 id="about-t" className="lp-h2">{c.about?.title || "נעים להכיר"}</h2>
              {c.about?.body && <p className="lp-lead">{c.about.body}</p>}
              {c.about?.approach && <div className="lp-approach"><h3>הגישה שלי</h3><p>{c.about.approach}</p></div>}
            </div>
            <div className="lp-about__photos" aria-hidden="true">
              <div data-reveal className="lp-about__p1"><TempImg src="/temp-imagery/floor.jpg" /></div>
              <div data-reveal data-reveal-delay="1" className="lp-about__p2"><TempImg src="/temp-imagery/studio.jpg" /></div>
            </div>
          </section>
        )}

        {/* 3 · Ways to train: centred heading, the cubes Or liked — light-blue cards with one deep-blue card for emphasis. */}
        {sections.includes("services") && services.length > 0 && (
          <section className="lp-section" id="services" aria-labelledby="svc-t">
            <div className="lp-head" data-reveal>
              <h2 id="svc-t" className="lp-h2">איך אפשר להתאמן איתי</h2>
              <p className="lp-sub">שלוש דרכים להתאמן, ואפשר לשלב ביניהן.</p>
            </div>
            <div className="lp-cubes">
              {services.map((s, i) => (
                <article key={s.kind + i} className={`cube ${i === services.length - 1 && services.length > 2 ? "cube--deep" : ""}`} data-reveal data-reveal-delay={String(i)}>
                  <TempImg src={svcImg[s.kind] ?? "/temp-imagery/studio.jpg"} className="cube__img" />
                  <div className="cube__body">
                    <span className="cube__icon"><Icon name={serviceIcon[s.kind]} size={22} /></span>
                    <h3>{s.title}</h3>
                    {s.body && <p>{s.body}</p>}
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* 4 · How to start: deep-blue rounded band, three steps divided by lines (jngle). */}
        <section className="lp-band-deep" id="how" aria-labelledby="how-t" data-reveal>
          <h2 id="how-t" className="lp-h2">איך מתחילים/ות?</h2>
          <ol className="lp-steps">
            <li><span className="lp-steps__icon"><Icon name="edit" size={24} /></span><span className="lp-steps__n num">01</span><h3>משאירים פרטים</h3><p>שם ודרך חזרה, בלי לפתוח חשבון ובלי שאלון בריאות.</p></li>
            <li><span className="lp-steps__icon"><Icon name="chat" size={24} /></span><span className="lp-steps__n num">02</span><h3>שיחת היכרות והתאמה הדדית</h3><p>מדברים על המטרות, על השגרה ועל מה שמתאים, ובודקים יחד שזו התאמה טובה לשני הצדדים.</p></li>
            <li><span className="lp-steps__icon"><Icon name="dumbbell" size={24} /></span><span className="lp-steps__n num">03</span><h3>תוכנית אישית</h3><p>מקבלים הזמנה לאפליקציה, ממלאים פרטים והצהרת בריאות, ואור בונה תוכנית שמתאימה לך.</p></li>
          </ol>
          <a className="btn lp-cta lp-cta--light" href="#contact">{cta}<Icon name="arrow" /></a>
        </section>

        {/* 5 · Plans: swipeable carousel; prices only when Or chose to show them. */}
        {showPlans && (
          <section className="lp-section" id="plans" aria-labelledby="plans-t">
            <div className="lp-head" data-reveal>
              <h2 id="plans-t" className="lp-h2">מסלולים</h2>
              <p className="lp-sub">אפשר להחליק בין המסלולים. התנאים המלאים מופיעים בתקנון שנחתם בהצטרפות.</p>
            </div>
            <div data-reveal>
              <PlansCarousel count={p.plans.length + 1}>
                {p.plans.map((pl) => (
                  <article key={pl.code} className="pc-card">
                    <span className="pc-card__icon"><Icon name="star" size={20} /></span>
                    <h3><Bidi text={pl.title} /></h3>
                    <p className="pc-card__price">{pl.price_minor !== undefined ? <span className="num">{ils(pl.price_minor, pl.currency)}</span> : <span className="pc-card__price--talk">המחיר נמסר בשיחת ההיכרות</span>}</p>
                    <ul className="pc-card__terms">
                      <li><Icon name="calendar" size={18} /><span>התחייבות ל־<bdi className="num">{pl.contract_months}</bdi> חודשים{pl.renewal === "monthly" ? ", ואחר כך חידוש חודשי" : ""}</span></li>
                      {pl.session_count ? <li><Icon name="dumbbell" size={18} /><span><bdi className="num">{pl.session_count}</bdi> מפגשים</span></li> : null}
                      {pl.response_cadence && <li><Icon name="chat" size={18} />{pl.response_cadence}</li>}
                      <li><Icon name="clock" size={18} />{pl.freeze_allowed ? "אפשר להקפיא לפי תנאי המסלול" : "ללא הקפאה"}</li>
                    </ul>
                    {pl.note && <p className="pc-card__note">{pl.note}</p>}
                    <a className="btn btn--primary btn--block" href="#contact" data-plan={pl.code}>שאלה על המסלול</a>
                  </article>
                ))}
                <article className="pc-card pc-card--deep">
                  <span className="pc-card__icon"><Icon name="chat" size={20} /></span>
                  <h3>תוכנית מותאמת</h3>
                  <p className="pc-card__note">לא בטוחים איזה מסלול מתאים? בשיחת ההיכרות בונים יחד את מה שנכון לך.</p>
                  <a className="btn btn--block lp-cta--light" href="#contact">{cta}</a>
                </article>
              </PlansCarousel>
            </div>
          </section>
        )}

        {/* 6 · FAQ: rounded white rows with a round toggle (Momentus). */}
        <section className="lp-section lp-faq-sec" id="faq" aria-labelledby="faq-t">
          <div className="lp-head" data-reveal><h2 id="faq-t" className="lp-h2">שאלות נפוצות</h2><p className="lp-sub">מה ששואלים לפני שפונים.</p></div>
          <div className="lp-faq">
            {faq.map(([q, a], i) => <details key={i} data-reveal><summary><span>{q}</span><span className="lp-faq__t" aria-hidden="true"><Icon name="down" size={18} /></span></summary><p>{a}</p></details>)}
          </div>
        </section>

        {/* 7 · Final CTA band with the lead form and a photo (jngle). */}
        {sections.includes("contact") && (
          <section className="lp-contact" id="contact" aria-labelledby="ct-t" data-reveal>
            <div className="lp-contact__copy">
              <h2 id="ct-t" className="lp-h2">בואו נדבר</h2>
              <p className="lp-lead">כתבו במשפט מה אתם מחפשים, ואור תחזור אליכם.</p>
              <ul className="lp-contact__alt">
                {c.contact?.instagram && <li><Icon name="globe" size={18} />אינסטגרם: <a href={`https://www.instagram.com/${c.contact.instagram}/`} rel="noopener noreferrer"><bdi>@{c.contact.instagram}</bdi></a></li>}
                {c.contact?.area && <li><Icon name="home" size={18} />{c.contact.area}</li>}
                {c.contact?.hours && <li><Icon name="clock" size={18} />{c.contact.hours}</li>}
              </ul>
              <TempImg src="/temp-imagery/group.jpg" className="lp-contact__img" />
            </div>
            <LeadForm plans={p.plans.map((x) => ({ code: x.code, title: x.title }))} />
          </section>
        )}
      </main>

      <footer className="lp-foot">
        <Wordmark size={22} />
        <nav aria-label="מידע משפטי" className="row"><Link href="/privacy">פרטיות</Link><Link href="/terms">תנאי שימוש</Link><Link href="/accessibility">נגישות</Link><Link href="/login">כניסת מתאמנים</Link></nav>
        <p className="meta">גרסת דף <bdi className="num">{p.version}</bdi></p>
      </footer>
    </div>
  );
}

function Unpublished() {
  return (
    <main id="main" className="lp-unpub">
      <Wordmark size={40} />
      <h1 className="display">הדף עוד לא פורסם</h1>
      <p className="muted">מתאמנים/ות קיימים/ות יכולים/ות להיכנס לחשבון.</p>
      <Link className="btn btn--primary" href="/login">כניסה</Link>
    </main>
  );
}
