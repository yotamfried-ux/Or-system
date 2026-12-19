import type { Metadata } from "next";
import { hiddenRobots } from "@/lib/robots-policy";
import Link from "next/link";
import { Wordmark } from "@/components/ui/brand";
import { Icon } from "@/components/ui/icons";
import { LeadForm } from "./lead-form";
import { ServiceCards } from "./service-cards";
import { Quiz } from "./quiz";
import { Reveal } from "./reveal";
import { WaIcon, WaLink } from "./wa";
import { FaqAsk } from "./faq-ask";
import { load, Photo, SiteHeader, SiteFooter, type Page, type Service } from "./site";
import * as L from "@/content/landing-2026-12-12";
import "./landing.css";

export async function generateMetadata(): Promise<Metadata> {
  const p = await load().catch(() => ({ published: false }) as Page);
  const index = process.env.LANDING_INDEXING === "on" && p.published;
  if (!p.published) return { title: "אור · אימונים וליווי אישי", robots: hiddenRobots() };
  const title = p.content.seo?.title || "אור · אימונים וליווי אישי";
  const description = p.content.seo?.description || p.content.hero?.subtitle || "אימונים וליווי אישי עם אור";
  const url = process.env.NEXT_PUBLIC_APP_URL ?? "http://127.0.0.1:3000";
  return { title: { absolute: title }, description, alternates: { canonical: url }, openGraph: { title, description, url, locale: "he_IL", type: "website", siteName: "אור", images: [{ url: "/or/og.jpg", width: 1200, height: 630, alt: "אור באימון סקוואט עם מוט" }] }, twitter: { card: "summary_large_image", images: ["/or/og.jpg"] }, robots: index ? { index, follow: index } : hiddenRobots() };
}

export default async function Landing() {
  const p = await load();
  if (!p.published) return <Unpublished />;
  const c = p.content;
  const sections = c.sections ?? ["about", "services", "contact"];
  const svc = (kind: Service["kind"]) => (c.services ?? []).find((s) => s.kind === kind && s.visible !== false);
  const cta = c.hero?.cta_label || "לשיחת התאמה בוואטסאפ";
  const paragraphs = (t?: string) => (t ?? "").split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  const online = svc("online"), personal = svc("personal"), group = svc("group");
  return (
    <div className="lp">
      <Reveal />
      <SiteHeader cta="וואטסאפ לאור" home />

      <main id="main">
        {/* 1 · Hero — Or's Momentus 7/5 split, recovered from the strongest earlier version: one dominant photo at full
            panel height, a display-scale headline, the note card layered over the photo, staged entrance. */}
        <section className="lp-hero" aria-labelledby="hero-t">
          <div className="lp-hero__copy">
            {c.hero?.eyebrow && <p className="lp-eyebrow lp-enter">{c.hero.eyebrow}</p>}
            <h1 id="hero-t" className="lp-hero__title lp-enter" style={{ animationDelay: "90ms" }}>{c.hero?.title}</h1>
            {c.hero?.subtitle && <p className="lp-hero__sub lp-enter" style={{ animationDelay: "180ms" }}>{c.hero.subtitle}</p>}
            <div className="lp-hero__ctas lp-enter" style={{ animationDelay: "270ms" }}>
              <WaLink topic="general" className="btn btn--primary lp-cta"><WaIcon />{cta}</WaLink>
              <a className="btn btn--quiet lp-cta lp-cta--ghost" href="#services">למסלולים<Icon name="arrow" size={18} /></a>
            </div>
          </div>
          <div className="lp-hero__media">
            <figure className="lp-photo lp-photo--hero"><Photo img={L.heroImage} sizes="(min-width:1024px) 40vw, calc(100vw - 40px)" priority /></figure>
            <div className="lp-hero__note lp-enter" style={{ animationDelay: "420ms" }}>
              <span className="lp-hero__note-tag">ליווי מותאם אישית</span>
              <p className="lp-hero__note-title">כוח, עקביות וליווי צמוד</p>
              <p className="lp-hero__note-body">תוכנית אימונים באפליקציה, מעקב אחרי טכניקה והתקדמות, והתאמה מלאה לשגרה שלך.</p>
            </div>
          </div>
        </section>

        {/* 2 · First connection — full-width dark band, photo beside a large statement (Or's page-1 composition). */}
        <section className="lp-motiv" aria-labelledby="motiv-t">
          <figure className="lp-photo" data-reveal><Photo img={L.motivation.image} sizes="(min-width:768px) 34vw, calc(100vw - 80px)" /></figure>
          <div className="lp-motiv__text" data-reveal data-reveal-delay="1">
            <h2 id="motiv-t">{L.motivation.title}</h2>
            <p>{L.motivation.body}</p>
          </div>
        </section>

        {/* 3 · Misconceptions — open editorial row (no box): statement in display type, Or's answer underneath. */}
        <section className="lp-myths lp-section" aria-labelledby="myths-t">
          <header className="lp-head" data-reveal><p className="lp-kicker">טעויות נפוצות</p><h2 id="myths-t" className="lp-h2">{L.myths.title}</h2></header>
          <ol className="lp-myths__list">
            {L.myths.items.map((m, i) => <li key={m.quote} data-reveal data-reveal-delay={String(i + 1)}>
              <span className="lp-myths__n" aria-hidden="true">0{i + 1}</span>
              <p className="lp-myths__q"><span className="sr-only">טעות נפוצה: </span>{m.quote}</p>
              <p className="lp-myths__a">{m.answer}</p>
            </li>)}
          </ol>
        </section>

        {/* 4 · About Or — photo with an offset colour block and a fact badge from her own biography; text on the page. */}
        {sections.includes("about") && <section className="lp-about2 lp-section" id="about" aria-labelledby="about-t">
          <div className="lp-about2__media" data-reveal>
            <figure className="lp-photo"><Photo img={L.aboutImage} sizes="(min-width:1024px) 44vw, calc(100vw - 40px)" /></figure>
            <p className="lp-about2__badge"><strong><bdi dir="ltr">10+</bdi></strong><span>שנים של למידה והתנסות באימונים</span></p>
          </div>
          <div className="lp-about2__text" data-reveal data-reveal-delay="1">
            <p className="lp-kicker">היכרות</p>
            <h2 id="about-t" className="lp-h2">{c.about?.title || "נעים להכיר, אני אור."}</h2>
            {paragraphs(c.about?.body).map((t, i) => <p key={t} className={i === 0 ? "lp-lead" : undefined}>{t}</p>)}
            {paragraphs(c.about?.approach).map((t) => <p key={t}>{t}</p>)}
            <p className="lp-about2__lead">{L.tracksIntro.lead}</p>
            <ul className="lp-tracks">{L.tracksIntro.items.map((t, i) => <li key={t.name}><span className="lp-tracks__icon" aria-hidden="true"><Icon name={i === 0 ? "user" : "chat"} size={18} /></span><span><strong>{t.name}</strong>{t.text}</span></li>)}</ul>
          </div>
        </section>}

        {/* 5 · Choose a track — three public categories (the four internal packages are unchanged). */}
        {sections.includes("services") && <section className="lp-svc lp-section" id="services" aria-labelledby="svc-t">
          <header className="lp-head" data-reveal><p className="lp-kicker">מסלולים</p><h2 id="svc-t" className="lp-h2">{L.services.title}</h2><p className="lp-sub">{L.services.lead}</p></header>
          <ServiceCards online={online} personal={personal} group={group} />
        </section>}

        {/* 6 · Suitability — heading and CTA beside a light-blue checklist, the "less suitable" list quieter below. */}
        <section className="lp-fit lp-section" id="fit" aria-labelledby="fit-t">
          <div className="lp-fit__head" data-reveal>
            <p className="lp-kicker">למי זה מתאים</p>
            <h2 id="fit-t" className="lp-h2">{L.suitability.title}</h2>
            <p className="lp-sub">{L.suitability.lead}</p>
            <WaLink topic="general" className="btn btn--primary lp-cta"><WaIcon />{L.suitability.cta}</WaLink>
          </div>
          <div className="lp-fit__lists" data-reveal data-reveal-delay="1">
            <ul className="lp-fit__yes" aria-label="מתאימים לליווי אם">
              {L.suitability.yes.map((t) => <li key={t}><span className="lp-mark lp-mark--yes" aria-hidden="true"><Icon name="check" size={14} /></span>{t}</li>)}
            </ul>
            <div className="lp-fit__no-wrap">
              <h3>{L.suitability.noTitle}</h3>
              <ul className="lp-fit__no" aria-label="פחות מתאימים אם">
                {L.suitability.no.map((t) => <li key={t}><span className="lp-mark lp-mark--no" aria-hidden="true"><Icon name="x" size={12} /></span>{t}</li>)}
              </ul>
            </div>
          </div>
        </section>

        {/* 7 · Testimonials: only genuine, approved quotes; the section is not rendered until they exist. */}
        {L.testimonials.length > 0 && <section className="lp-quotes lp-section" aria-labelledby="q-t">
          <header className="lp-head"><h2 id="q-t" className="lp-h2">מה המתאמנים מספרים</h2></header>
          <ul>{L.testimonials.map((t) => <li key={t.name}><blockquote>{t.quote}</blockquote><p><strong>{t.name}</strong>{t.track && ` · ${t.track}`}</p></li>)}</ul>
        </section>}

        {/* 8 · Questionnaire — light-blue band, the questions on a white sheet; recommendation → contextual WhatsApp. */}
        <section className="lp-quiz" id="quiz" aria-labelledby="quiz-t">
          <div className="lp-quiz__head" data-reveal><p className="lp-kicker">שאלון התאמה</p><h2 id="quiz-t" className="lp-h2">{L.quiz.title}</h2><p className="lp-sub">{L.quiz.lead}</p></div>
          <div data-reveal data-reveal-delay="1"><Quiz /></div>
        </section>

        {/* 9 · FAQ — sticky heading with the quick-question action beside Or's nine questions. */}
        <section className="lp-faq2 lp-section" id="faq" aria-labelledby="faq-t">
          <div className="lp-faq2__head" data-reveal>
            <p className="lp-kicker">שאלות ותשובות</p>
            <h2 id="faq-t" className="lp-h2">{L.faq.title}</h2>
            <p className="lp-sub">{L.faq.ask}</p>
            <FaqAsk />
          </div>
          <div className="lp-faq2__list" data-reveal data-reveal-delay="1">
            {L.faq.items.map(([q, a]) => <details key={q} name="faq"><summary><span>{q}</span><span className="lp-faq2__t" aria-hidden="true"><Icon name="plus" size={18} /></span></summary><div className="lp-faq2__a"><p>{a}</p></div></details>)}
          </div>
        </section>

        {/* 10 · Closing — the first step is one word: dark band, Or's photo, a WhatsApp-style example, accent CTA. */}
        {sections.includes("contact") && <section className="lp-final" id="contact" aria-labelledby="final-t">
          <figure className="lp-photo" data-reveal><Photo img={L.finale.image} sizes="(min-width:768px) 36vw, calc(100vw - 80px)" /></figure>
          <div className="lp-final__copy" data-reveal data-reveal-delay="1">
            <h2 id="final-t" className="lp-h2">{L.finale.title}</h2>
            <p className="lp-final__body">{L.finale.body}</p>
            <div className="lp-chat" role="img" aria-label="דוגמה לשיחה: שולחים ״כוח״ ואור עונה עם שאלה קצרה">
              <p className="lp-chat__out">{L.finale.example[0]}</p>
              <p className="lp-chat__in">{L.finale.example[1]}</p>
            </div>
            <WaLink topic="word" className="btn btn--accent lp-cta lp-final__cta"><WaIcon />{L.finale.cta}</WaLink>
            {process.env.LEADS_ENABLED === "on" && <div className="lp-final__form">
              <h3>מעדיפים שאחזור אליכם?</h3>
              <LeadForm plans={p.plans.map((x) => ({ code: x.code, title: x.title }))} />
            </div>}
          </div>
        </section>}
      </main>
      <SiteFooter />
    </div>
  );
}

function Unpublished() {
  return (
    <div className="lp">
      <main id="main" className="lp-unpub">
        <Wordmark size={40} />
        <h1 className="display">הדף עוד לא פורסם</h1>
        <p className="muted">מתאמנים/ות קיימים/ות יכולים/ות להיכנס לחשבון.</p>
        <Link className="btn btn--primary" href="/login">כניסה</Link>
      </main>
      <SiteFooter />
    </div>
  );
}
