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
        {/* 1 · Hero (Momentus 7/5 split): authentic photo, headline, introduction, WhatsApp. */}
        <section className="lp-hero" aria-labelledby="hero-t">
          <div className="lp-hero__split">
            <div className="lp-hero__copy">
              {c.hero?.eyebrow && <p className="lp-eyebrow lp-enter">{c.hero.eyebrow}</p>}
              <h1 id="hero-t" className="lp-hero__title lp-enter" style={{ animationDelay: "80ms" }}>{c.hero?.title}</h1>
              {c.hero?.subtitle && <p className="lp-hero__sub lp-enter" style={{ animationDelay: "160ms" }}>{c.hero.subtitle}</p>}
              <div className="lp-hero__ctas lp-enter" style={{ animationDelay: "240ms" }}>
                <WaLink topic="general" className="btn lp-cta btn--primary"><WaIcon />{cta}</WaLink>
                <a className="btn lp-cta btn--quiet" href="#services">למסלולים</a>
              </div>
            </div>
            <div className="lp-hero__media-col">
              <figure className="lp-hero__media"><Photo img={L.heroImage} sizes="(min-width:1024px) 34vw, (min-width:640px) calc(100vw - 128px), calc(100vw - 80px)" priority /></figure>
              <div className="lp-hero__note">
                <span className="lp-eyebrow lp-hero__note-tag">ליווי מותאם אישית</span>
                <p className="lp-hero__note-title">כוח, עקביות וליווי צמוד</p>
                <p className="lp-hero__note-body">תוכנית אימונים באפליקציה, מעקב אחרי טכניקה והתקדמות, והתאמה מלאה לשגרה שלך.</p>
              </div>
            </div>
          </div>
        </section>

        {/* 2 · First connection: Or's page-1 composition (photo beside a large statement), in the Momentus palette. */}
        <section className="lp-motiv" aria-labelledby="motiv-t" data-reveal>
          <figure><Photo img={L.motivation.image} sizes="(min-width:640px) 32vw, calc(100vw - 80px)" /></figure>
          <div>
            <h2 id="motiv-t">{L.motivation.title}</h2>
            <p>{L.motivation.body}</p>
          </div>
        </section>

        {/* 3 · Three common misconceptions (page 2 structure: statement | explanation rows). */}
        <section className="lp-myths" aria-labelledby="myths-t" data-reveal>
          <h2 id="myths-t">{L.myths.title}</h2>
          <ol>
            {L.myths.items.map((m) => <li key={m.quote}><p className="lp-myths__q"><span className="lp-myths__label">טעות נפוצה</span>{m.quote}</p><p>{m.answer}</p></li>)}
          </ol>
        </section>

        {/* 4 · About Or. */}
        {sections.includes("about") && <section className="lp-about2" id="about" aria-labelledby="about-t" data-reveal>
          <figure><Photo img={L.aboutImage} sizes="(min-width:1024px) 46vw, (min-width:640px) calc(100vw - 128px), calc(100vw - 80px)" /></figure>
          <div className="lp-about2__text">
            <h2 id="about-t">{c.about?.title || "נעים להכיר, אני אור."}</h2>
            {paragraphs(c.about?.body).map((t) => <p key={t}>{t}</p>)}
            {paragraphs(c.about?.approach).map((t) => <p key={t}>{t}</p>)}
            <p className="lp-about2__lead">{L.tracksIntro.lead}</p>
            <ul className="lp-tracks">{L.tracksIntro.items.map((t) => <li key={t.name}><strong>{t.name}</strong> | {t.text}</li>)}</ul>
          </div>
        </section>}

        {/* 5 · Choose a track: three public service categories (the four internal packages are unchanged). */}
        {sections.includes("services") && <section className="lp-svc" id="services" aria-labelledby="svc-t">
          <div className="lp-head2"><h2 id="svc-t">{L.services.title}</h2><p>{L.services.lead}</p></div>
          <ServiceCards online={online} personal={personal} group={group} />
        </section>}

        {/* 6 · Suitability (page 5). */}
        <section className="lp-fit" id="fit" aria-labelledby="fit-t" data-reveal>
          <div className="lp-fit__head">
            <h2 id="fit-t">{L.suitability.title}</h2>
            <p>{L.suitability.lead}</p>
            <WaLink topic="general" className="btn btn--primary"><WaIcon />{L.suitability.cta}</WaLink>
          </div>
          <div className="lp-fit__lists">
            <ul className="lp-fit__yes" aria-label="מתאימים לליווי אם">
              {L.suitability.yes.map((t) => <li key={t}><span className="lp-mark lp-mark--yes" aria-hidden="true"><Icon name="check" size={14} /></span>{t}</li>)}
            </ul>
            <h3>{L.suitability.noTitle}</h3>
            <ul className="lp-fit__no" aria-label="פחות מתאימים אם">
              {L.suitability.no.map((t) => <li key={t}><span className="lp-mark lp-mark--no" aria-hidden="true"><Icon name="x" size={12} /></span>{t}</li>)}
            </ul>
          </div>
        </section>

        {/* 7 · Testimonials: only genuine, approved quotes; the section is not rendered until they exist. */}
        {L.testimonials.length > 0 && <section className="lp-quotes" aria-labelledby="q-t">
          <h2 id="q-t">מה המתאמנים מספרים</h2>
          <ul>{L.testimonials.map((t) => <li key={t.name}><blockquote>{t.quote}</blockquote><p><strong>{t.name}</strong>{t.track && ` · ${t.track}`}</p></li>)}</ul>
        </section>}

        {/* 8 · Suitability questionnaire → recommendation → contextual WhatsApp. */}
        <section className="lp-quiz" id="quiz" aria-labelledby="quiz-t">
          <div className="lp-quiz__head"><h2 id="quiz-t">{L.quiz.title}</h2><p>{L.quiz.lead}</p></div>
          <Quiz />
        </section>

        {/* 9 · FAQ (nine questions, Or's wording). */}
        <section className="lp-faq2" id="faq" aria-labelledby="faq-t">
          <div className="lp-faq2__head">
            <h2 id="faq-t">{L.faq.title}</h2>
            <p>{L.faq.ask}</p>
            <WaLink topic="general" className="btn btn--quiet"><WaIcon />לשאול בוואטסאפ</WaLink>
          </div>
          <div className="lp-faq2__list">
            {L.faq.items.map(([q, a]) => <details key={q}><summary><span>{q}</span><span className="lp-faq2__t" aria-hidden="true"><Icon name="plus" size={18} /></span></summary><p>{a}</p></details>)}
          </div>
        </section>

        {/* 10 · Closing: the first step is one word. */}
        {sections.includes("contact") && <section className="lp-final" id="contact" aria-labelledby="final-t">
          <figure><Photo img={L.finale.image} sizes="(min-width:768px) 38vw, calc(100vw - 80px)" /></figure>
          <div className="lp-final__copy">
            <h2 id="final-t">{L.finale.title}</h2>
            <p>{L.finale.body}</p>
            <div className="lp-chat" role="img" aria-label="דוגמה לשיחה: שולחים ״כוח״ ואור עונה עם שאלה קצרה">
              <p className="lp-chat__out">{L.finale.example[0]}</p>
              <p className="lp-chat__in">{L.finale.example[1]}</p>
            </div>
            <WaLink topic="word" className="btn btn--primary lp-final__cta"><WaIcon />{L.finale.cta}</WaLink>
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
    <main id="main" className="lp-unpub">
      <Wordmark size={40} />
      <h1 className="display">הדף עוד לא פורסם</h1>
      <p className="muted">מתאמנים/ות קיימים/ות יכולים/ות להיכנס לחשבון.</p>
      <Link className="btn btn--primary" href="/login">כניסה</Link>
    </main>
  );
}
