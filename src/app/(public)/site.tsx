import Link from "next/link";
import {cache} from "react";
import { requestDb } from "@/lib/db/server";
import { Wordmark } from "@/components/ui/brand";
import { Icon } from "@/components/ui/icons";
import { WaLink } from "./wa";
import { WHATSAPP } from "@/content/business";
import { BASIS, money } from "@/lib/price";
import * as L from "@/content/landing-2026-12-12";

export type Service = { kind: "online" | "personal" | "group"; title: string; body?: string; visible?: boolean };
export type Plan = { code: string; tier: string; title: string; contract_months:number; session_count?:number; price_minor?:number; price_basis?:"month"|"term"; currency?:string; included?:string[]; note?:string };
export type Content = {
  hero?: { eyebrow?: string; title?: string; subtitle?: string; cta_label?: string };
  about?: { title?: string; body?: string; approach?: string };
  plans?: {code:string}[]; services?: Service[]; contact?: { phone?: string; email?: string; instagram?: string; area?: string; hours?: string };
  seo?: { title?: string; description?: string }; photos?: { object: string; alt: string; slot: string }[]; sections?: string[];
};
export type Page = { published: false } | { published: true; version: number; content: Content; plans: Plan[] };

export const load=cache(async function load(): Promise<Page> {
  const storeDb = await requestDb();
  const { data, error } = await storeDb.rpc("landing_page_v1");
  if (error) throw new Error("landing_unavailable");
  return data as unknown as Page;
});

export function offersOnline(page:Page) {
  return page.published && (page.content.sections??defaultSections).includes("services")
    && !!page.content.services?.some(s=>s.kind==="online" && s.visible!==false);
}

export function Photo({ img, sizes, priority, className = "" }: { img: L.Img; sizes: string; priority?: boolean; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={className} src={L.src(img)} srcSet={L.srcSet(img)} sizes={sizes} width={img.w} height={img.h} alt={img.alt}
    loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : undefined} decoding="async" />;
}

export const defaultSections = ["about","services","plans","gallery","contact"];
export function SiteHeader({ cta, home = false, sections=defaultSections }: { cta: string; home?: boolean; sections?:string[] }) {
  const links = <>
    {sections.includes("about") && <a href={home?"#about":"/#sec-about"}>היכרות</a>}
    {sections.includes("services") && <a href={home?"#services":"/#sec-tracks"}>מסלולים</a>}
    <a href={home?"#fit":"/#sec-fitcheck"}>למי מתאים</a>
    <a href={home?"#quiz":"/#sec-questionnaire"}>שאלון התאמה</a>
    <a href={home?"#faq":"/#sec-faq"}>שאלות</a>
  </>;
  return (
    <header className="lp-pill">
      <Link href="/" aria-label="אור · דף הבית" className="lp-pill__brand"><Wordmark size={26} /></Link>
      <nav aria-label="ניווט באתר" className="lp-pill__links">{links}</nav>
      <div className="lp-pill__actions">
        <Link className="btn btn--sm btn--quiet lp-pill__login" href="/login"><Icon name="user" size={18} />כניסה לחשבון</Link>
        <WaLink topic="general" className="btn btn--sm btn--primary">{cta}</WaLink>
        <details className="lp-menu">
          <summary className="iconbtn" aria-label="תפריט"><Icon name="list" /></summary>
          <nav aria-label="ניווט באתר (נייד)" className="lp-menu__panel">{links}<Link className="btn btn--quiet" href="/login"><Icon name="user" />כניסה לחשבון</Link></nav>
        </details>
      </div>
    </header>
  );
}

export function SiteFooter({contact}:{contact?:Content["contact"]}={}) {
  return (
    <footer className="lp-foot">
      <Wordmark size={22} />
      <nav aria-label="מידע משפטי" className="row"><Link href="/privacy">פרטיות</Link><Link href="/terms">תנאי שימוש</Link><Link href="/accessibility">נגישות</Link><Link href="/login">כניסה לחשבון</Link></nav>
      <ContactDetails contact={contact}/>
      <p className="meta">וואטסאפ: <WaLink topic="general" className="lp-foot__wa"><bdi dir="ltr">{WHATSAPP.local.replace(/^(\d{3})(\d+)/, "$1-$2")}</bdi></WaLink> · © אור</p>
    </footer>
  );
}


export function PlanTerms({plan}:{plan:Plan}) {
  return <div className="stack">
    <h3>{plan.title}</h3>
    <p>משך בחודשים · {plan.contract_months}{plan.session_count!=null && <> · מפגשים · {plan.session_count}</>}</p>
    {plan.price_minor!=null && plan.currency && <strong><bdi>{money(plan.price_minor,plan.currency)}</bdi>{plan.price_basis&&" "+BASIS[plan.price_basis]}</strong>}
    {!!plan.included?.length && <ul>{plan.included.map(line=><li key={line}>{line}</li>)}</ul>}
    {plan.note && <p>{plan.note}</p>}
  </div>;
}

export function ContactDetails({contact}:{contact?:Content["contact"]}) {
  return contact && Object.keys(contact).length>0 && <div className="row" style={{flexWrap:"wrap",justifyContent:"center",overflowWrap:"anywhere"}}>
        {contact.phone && <bdi dir="ltr">{contact.phone}</bdi>}
        {contact.email && <bdi dir="ltr">{contact.email}</bdi>}
        {contact.instagram && <bdi dir="ltr">@{contact.instagram}</bdi>}
        {contact.area && <span>{contact.area}</span>}
        {contact.hours && <span>{contact.hours}</span>}
      </div>;
}
