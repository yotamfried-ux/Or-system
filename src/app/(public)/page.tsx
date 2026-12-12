import type { Metadata } from "next";
import type { ReactNode } from "react";
import { hiddenRobots } from "@/lib/robots-policy";
import Link from "next/link";
import { requestDb } from "@/lib/db/server";
import { Wordmark } from "@/components/ui/brand";
import { Icon } from "@/components/ui/icons";
import { Bidi } from "@/components/ui/bidi";
import { LeadForm } from "./lead-form";
import plans from "@/content/plans.json";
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
  const storeDb = await requestDb();
  const { data, error } = await storeDb.rpc("landing_page_v1");
  if (error) throw new Error("landing_unavailable");
  return data as unknown as Page;
}

export async function generateMetadata(): Promise<Metadata> {
  const p = await load().catch(() => ({ published: false }) as Page);
  const index = process.env.LANDING_INDEXING === "on" && p.published;
  if (!p.published) return { title: "אור · אימונים וליווי אישי", robots: hiddenRobots() };
  const title = p.content.seo?.title || "אור · אימונים וליווי אישי";
  const description = p.content.seo?.description || p.content.hero?.subtitle || "אימונים וליווי אישי עם אור";
  const url = process.env.NEXT_PUBLIC_APP_URL ?? "http://127.0.0.1:3000";
  return { title: { absolute: title }, description, alternates: { canonical: url }, openGraph: { title, description, url, locale: "he_IL", type: "website", siteName: "אור", images: [{ url: "/or/og.jpg", width: 1200, height: 630, alt: "אור · אימונים וליווי אישי" }] }, twitter: { card: "summary_large_image", images: ["/or/og.jpg"] }, robots: index ? { index, follow: index } : hiddenRobots() };
}


// Faceless illustrative imagery (not Or, her studio or her clients); internal asset notes live in docs/handoff/illustrative-imagery.md.
const svcImg: Record<Service["kind"], string> = { online: "/or/img/stilllife.jpg", personal: "/or/img/barbell.jpg", group: "/or/img/group.jpg" };
const ils = (minor: number, cur?: string | null) => new Intl.NumberFormat("he-IL", { style: "currency", currency: cur || "ILS", maximumFractionDigits: minor % 100 ? 2 : 0 }).format(minor / 100);

function SceneImg({ src, className = "" }: { src: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <figure className={`lp-img ${className}`}><img src={src} alt="" decoding="async" loading="lazy" /></figure>;
}

const faq: [string, ReactNode][] = [
  ["צריך לפתוח חשבון כדי לפנות?", "לא. משאירים שם ודרך חזרה, וזהו. חשבון נפתח רק אם מחליטים להצטרף."],
  ["צריך למלא הצהרת בריאות כדי לפנות?", "לא. הצהרת הבריאות נחתמת רק בהצטרפות, בתוך האפליקציה, ונשמרת באופן פרטי."],
  ["אני מתחיל/ה מאפס. זה מתאים לי?", "שיחת ההיכרות נועדה בדיוק לזה: מבינים יחד מאיפה מתחילים, ומה מתאים לך."],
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
  const gallery=c.photos?.filter(x=>x.slot==="gallery")??[];
  const picture=(asset:NonNullable<Content["photos"]>[number]|undefined,fallback:string)=>asset
    ? <figure className="lp-img"><img src={`/api/v1/landing/media/${asset.object.split("/")[1]}`} alt={asset.alt} loading="lazy"/></figure>
    : <SceneImg src={fallback}/>;
  const services = (c.services ?? []).filter((s) => s.visible !== false);
  const sections = c.sections ?? ["about", "services", "plans", "contact"];
  const cta = c.hero?.cta_label || "לשיחת היכרות";
  const showPlans = sections.includes("plans") && p.plans.length > 0;
  const contact = sections.includes("contact");
  const items = p.plans.map(pl => {
    const offer = Object.hasOwn(plans.offers, pl.tier) ? plans.offers[pl.tier as keyof typeof plans.offers] : null;
    const title = offer && process.env.REVIEW_DEPLOYMENT === "on" ? offer.title : pl.title;
    return { ...pl, offer, title };
  });
  const links = <>
    {sections.includes("about") && <a href="#about">היכרות</a>}
    {sections.includes("services") && <a href="#services">אימונים</a>}
    <a href="#how">איך מתחילים</a>
    {showPlans && <a href="#plans">מסלולים</a>}
    <a href="#faq">שאלות</a>
  </>;
  return (
    <div className="lp">
      <header className="lp-pill">
        <Link href="/" aria-label="אור · דף הבית" className="lp-pill__brand"><Wordmark size={26} /></Link>
        <nav aria-label="ניווט באתר" className="lp-pill__links">{links}</nav>
        <div className="lp-pill__actions">
          <Link className="btn btn--sm btn--quiet lp-pill__login" href="/login"><Icon name="user" size={18} />כניסת מתאמנים</Link>
          {contact && <a className="btn btn--sm btn--primary" href="#contact">{cta}</a>}
          <details className="lp-menu">
            <summary className="iconbtn" aria-label="תפריט"><Icon name="list" /></summary>
            <nav aria-label="ניווט באתר (נייד)" className="lp-menu__panel">{links}<Link className="btn btn--quiet" href="/login"><Icon name="user" />כניסת מתאמנים</Link></nav>
          </details>
        </div>
      </header>

      <main id="main">
        {/* 1 · Hero: Momentus 7/5 split (copy column + image/note card). */}
        <section className="lp-hero" aria-labelledby="hero-t">
          <div className="lp-hero__split">
            <div className="lp-hero__copy">
              {c.hero?.eyebrow && <p className="lp-eyebrow lp-enter">{c.hero.eyebrow}</p>}
              <h1 id="hero-t" className="lp-hero__title lp-enter" style={{ animationDelay: "80ms" }}>{c.hero?.title}</h1>
              {c.hero?.subtitle && <p className="lp-hero__sub lp-enter" style={{ animationDelay: "160ms" }}>{c.hero.subtitle}</p>}
              <div className="lp-hero__ctas lp-enter" style={{ animationDelay: "240ms" }}>
                {contact && <a className="btn lp-cta btn--primary" href="#contact">{cta}<Icon name="arrow" /></a>}
                {showPlans && <a className="btn lp-cta btn--quiet" href="#plans">למסלולים</a>}
              </div>
            </div>
            <div className="lp-hero__media-col">
              <figure className="lp-hero__media">
                {hero
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={`/api/v1/landing/media/${hero.object.split("/")[1]}`} alt={hero.alt} />
                  : <picture><source srcSet="/or/hero-squat.webp" type="image/webp" /><img src="/or/hero-squat.jpg" alt="אור באימון סקוואט עם מוט" width={1066} height={1600} fetchPriority="high" /></picture>}
                <figcaption>{hero?.alt ?? "אור באימון סקוואט עם מוט"}</figcaption>
              </figure>
              <div className="lp-hero__note">
                <span className="lp-eyebrow lp-hero__note-tag">ליווי מותאם אישית</span>
                <p className="lp-hero__note-title">כוח, עקביות וליווי צמוד</p>
                <p className="lp-hero__note-body">תוכנית אימונים באפליקציה, מעקב אחרי טכניקה והתקדמות, והתאמה מלאה לשגרה שלך.</p>
              </div>
            </div>
          </div>
        </section>

        {(sections.includes("about") || sections.includes("services")) && <div className="lp-pair">
          {sections.includes("about") && <section className="lp-about" id="about" aria-labelledby="about-t">
            <span className="lp-kicker">היכרות</span>
            <h2 id="about-t">{c.about?.title || "נעים להכיר, אני אור"}</h2>
            <p>{c.about?.body || plans.intro[0]}</p>
            <div className="lp-approach"><h3>הגישה שלי</h3><p>{c.about?.approach || plans.intro.slice(1,3).join(" ")}</p></div>
            <div className="lp-about__photos">{picture(photo("about"),"/or/img/floor.jpg")}{picture(gallery[0],"/or/img/studio.jpg")}</div>
          </section>}
          {sections.includes("services") && services.length > 0 && <section className="lp-cubes" id="services" aria-label="איך אפשר להתאמן איתי">
            {services.map((s,i) => <article key={s.kind} className="cube">
              {picture(gallery[{online:1,personal:2,group:3}[s.kind]],svcImg[s.kind])}
              <div><span className="cube__icon num">{String(i+1).padStart(2,"0")}</span>
              <h2>{s.title}</h2><p>{s.body}</p></div>
            </article>)}
          </section>}
        </div>}

        <section className="lp-how" id="how" aria-labelledby="how-t">
          <div className="spread"><h2 id="how-t">איך מתחילים/ות?</h2>
            {contact && <a className="btn btn--sm btn--accent" href="#contact">{cta}</a>}
          </div>
          <ol className="lp-steps">
            <li><strong>01 · משאירים פרטים</strong><p>שם ודרך חזרה, בלי לפתוח חשבון ובלי שאלון בריאות.</p></li>
            <li><strong>02 · שיחת היכרות והתאמה הדדית</strong><p>מדברים על המטרות, על השגרה ועל מה שמתאים, ובודקים יחד התאמה.</p></li>
            <li><strong>03 · תוכנית אישית</strong><p>מקבלים הזמנה לאפליקציה ואור בונה תוכנית שמתאימה לך.</p></li>
          </ol>
        </section>

        {showPlans && <section id="plans" aria-labelledby="plans-t" className="stack">
          <h2 id="plans-t">מסלולים</h2>
          <p>{plans.intro[3]} {plans.intro[6]}</p>
          <PlansCarousel count={items.length}>
            {items.map(pl => <article key={pl.code} className="pc-card" data-tier={pl.tier}>
              <h3><Bidi text={pl.title} /></h3>
              <strong>{pl.price_minor != null ? ils(pl.price_minor,pl.currency) : "המחיר נמסר בשיחת ההיכרות"}</strong>
              <ul>{pl.offer?.features.map(f => <li key={f}>{f}</li>)}
                {process.env.REVIEW_DEPLOYMENT !== "on" && <li>{pl.contract_months} חודשים{pl.session_count ? " · "+pl.session_count+" מפגשים" : ""}</li>}
              </ul>
              {pl.note && <p>{pl.note}</p>}
              {contact && <a className="btn btn--primary" href="#contact" data-plan={pl.code}>שאלה על המסלול</a>}
            </article>)}
          </PlansCarousel>
          <details><summary>השוואה מהירה בין המסלולים</summary>
            <p>{plans.intro[4]}</p><p>{plans.intro[5]}</p>
            <div className="lp-compare" tabIndex={0} role="region" aria-label="טבלת השוואה">
              <table><thead><tr>{plans.headers.map(h=><th key={h}>{h}</th>)}</tr></thead>
              <tbody>{items.map(pl=>pl.offer && <tr key={pl.code}>{pl.offer.comparison.map(v=><td key={v}>{v}</td>)}</tr>)}</tbody></table>
            </div>
          </details>
        </section>}
        <section className="lp-section lp-faq-sec" id="faq" aria-labelledby="faq-t">
          <div className="lp-head"><h2 id="faq-t" className="lp-h2">שאלות נפוצות</h2><p className="lp-sub">מה ששואלים לפני שפונים.</p></div>
          <div className="lp-faq">
            {faq.map(([q, a], i) => <details key={i}><summary><span>{q}</span><span className="lp-faq__t" aria-hidden="true"><Icon name="down" size={18} /></span></summary><p>{a}</p></details>)}
          </div>
        </section>
        {sections.includes("contact") && (
          <section className="lp-contact" id="contact" aria-labelledby="ct-t">
            <div className="lp-contact__copy">
              <h2 id="ct-t" className="lp-h2">בואו נדבר</h2>
              <p className="lp-lead">השאירו פרטים לשיחת היכרות, ואור תחזור אליכם.</p>
              <ul className="lp-contact__alt">
                {c.contact?.instagram && <li><Icon name="globe" size={18} />אינסטגרם: <a href={`https://www.instagram.com/${c.contact.instagram}/`} rel="noopener noreferrer"><bdi>@{c.contact.instagram}</bdi></a></li>}
                {c.contact?.area && <li><Icon name="home" size={18} />{c.contact.area}</li>}
                {c.contact?.hours && <li><Icon name="clock" size={18} />{c.contact.hours}</li>}
              </ul>

            </div>
            {process.env.LEADS_ENABLED === "on"
              ? <LeadForm plans={items.map((x) => ({ code: x.code, title: x.title }))} />
              : <div className="lp-contact__closed" role="status"><h3>הפנייה דרך האתר תיפתח בקרוב</h3>{c.contact?.instagram && <p>בינתיים אפשר לפנות לאור ישירות דרך האינסטגרם.</p>}</div>}
          </section>
        )}
      </main>

      <footer className="lp-foot">
        <Wordmark size={22} />
        <nav aria-label="מידע משפטי" className="row"><Link href="/privacy">פרטיות</Link><Link href="/terms">תנאי שימוש</Link><Link href="/accessibility">נגישות</Link><Link href="/login">כניסת מתאמנים</Link></nav>
        <p className="meta">© אור</p>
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
