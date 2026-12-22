import {appOrigin} from "@/server/app-origin";
import type { Metadata } from "next";
import Link from "next/link";
import { hiddenRobots } from "@/lib/robots-policy";
import { Icon } from "@/components/ui/icons";
import * as L from "@/content/landing-2026-12-12";
import { load, offersOnline, Photo, SiteFooter, SiteHeader } from "../site";
import { WaIcon, WaLink } from "../wa";
import { Reveal } from "../reveal";
import "../landing.css";

export async function generateMetadata(): Promise<Metadata> {
  const p = await load().catch(() => ({ published: false as const }));
  if(!offersOnline(p)) return {title:"אור",robots:hiddenRobots()};
  const index = process.env.LANDING_INDEXING === "on" && process.env.REVIEW_DEPLOYMENT!=="on";
  const title = "ליווי אונליין · BASIC ו-PREMIUM · אור";
  const description = "ליווי אונליין עם אור: שיחת פתיחה, שאלון מקיף, הגדרת מטרות ותוכנית אימונים אישית באפליקציה. השוואה בין BASIC ל-PREMIUM.";
  const url = (appOrigin() ?? "http://127.0.0.1:3000") + "/online";
  return { title: { absolute: title }, description, alternates: { canonical: url }, openGraph: { title, description, url, locale: "he_IL", type: "website", siteName: "אור", images: [{ url: "/or/og.jpg", width: 1200, height: 630, alt: "אור באימון סקוואט עם מוט" }] }, robots: index ? { index, follow: index } : hiddenRobots() };
}

export default async function OnlinePage() {
  const p = await load();
  if (!p.published || !offersOnline(p)) return <main id="main" className="lp-unpub"><h1 className="display">הדף עוד לא פורסם</h1><Link className="btn btn--primary" href="/login">כניסה</Link></main>;
  const O = L.online;
  return (
    <div className="lp">
      <Reveal />
      <SiteHeader sections={p.content.sections} cta="וואטסאפ לאור" />
      <main id="main">
        <nav aria-label="מיקום בדף" className="lp-crumbs"><a href={p.content.sections && !p.content.sections.includes("services")?"/":"/#sec-tracks"}><Icon name="back" size={16} />{p.content.sections && !p.content.sections.includes("services")?"חזרה לדף הבית":"חזרה לכל המסלולים"}</a></nav>
        <section className="lp-online-hero" aria-labelledby="on-t">
          <div className="lp-online-hero__copy">
            <p className="lp-eyebrow">ONLINE</p>
            <h1 id="on-t" className="lp-hero__title">{O.title}</h1>
            <p className="lp-hero__sub">{L.services.online.body}</p>
            <p className="lp-online-hero__lead">{O.lead}</p>
            <ol className="lp-online-steps">{O.includes.map((x, i) => <li key={x}><span className="num" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>{x}</li>)}</ol>
            <WaLink topic="online" className="btn lp-cta btn--primary"><WaIcon />לפרטים ולבדיקת התאמה</WaLink>
          </div>
          <figure className="lp-online-hero__media"><Photo img={O.image} sizes="(min-width:768px) 38vw, calc(100vw - 80px)" priority /></figure>
        </section>

        <section aria-labelledby="pk-t" className="lp-pk lp-section">
          <header className="lp-head"><p className="lp-kicker">שני מסלולים</p><h2 id="pk-t" className="lp-h2">שני מסלולי אונליין</h2></header>
          <div className="lp-pk__grid">
            {O.plans.map((pl) => (
              <article key={pl.code} data-reveal data-reveal-delay={pl.code === "premium" ? "1" : undefined} className={`lp-pk__card lp-pk__card--${pl.code}`} aria-labelledby={`pk-${pl.code}`}>
                <h3 id={`pk-${pl.code}`}><bdi>{pl.name}</bdi></h3>
                <ul>{pl.features.map((f) => <li key={f}><Icon name="check" size={16} />{f}</li>)}</ul>
                <p className="meta">{O.priceNote}</p>
                <WaLink topic={pl.code} className={`btn ${pl.code === "premium" ? "btn--accent" : "btn--primary"}`}><WaIcon />שאלה על <bdi>{pl.name}</bdi></WaLink>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="cmp-t" className="lp-cmp lp-section">
          <header className="lp-head"><p className="lp-kicker">השוואה</p><h2 id="cmp-t" className="lp-h2">השוואה בין המסלולים</h2></header>
          <div className="lp-cmp__wrap" data-reveal tabIndex={0} role="region" aria-labelledby="cmp-t">
            <table>
              <caption className="sr-only">מה כולל כל מסלול אונליין</caption>
              <thead><tr><th scope="col">מה כלול</th><th scope="col"><bdi>BASIC</bdi></th><th scope="col"><bdi>PREMIUM</bdi></th></tr></thead>
              <tbody>{O.compare.map(([what, b, pr]) => <tr key={what}><th scope="row">{what}</th><Cell v={b} /><Cell v={pr} /></tr>)}</tbody>
            </table>
          </div>
        </section>

        <section className="lp-final lp-final--compact" aria-labelledby="on-cta">
          <div className="lp-final__copy">
            <h2 id="on-cta" className="lp-h2">לא בטוחים איזה מסלול?</h2>
            <p className="lp-final__body">{L.services.lead}</p>
            <div className="row">
              <WaLink topic="online" className="btn btn--primary"><WaIcon />לשיחת התאמה בוואטסאפ</WaLink>
              <a className="btn btn--quiet" href="/#sec-questionnaire">לשאלון ההתאמה</a>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter contact={p.content.contact} />
    </div>
  );
}

function Cell({ v }: { v: string }) {
  if (v === "✓") return <td><Icon name="check" size={18} /><span className="sr-only">כלול</span></td>;
  if (v === "—") return <td><span aria-hidden="true">—</span><span className="sr-only">לא כלול</span></td>;
  return <td>{v}</td>;
}
