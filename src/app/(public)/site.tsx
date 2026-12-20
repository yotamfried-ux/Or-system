import Link from "next/link";
import { requestDb } from "@/lib/db/server";
import { Wordmark } from "@/components/ui/brand";
import { Icon } from "@/components/ui/icons";
import { WaLink } from "./wa";
import { WHATSAPP } from "@/content/business";
import * as L from "@/content/landing-2026-12-12";

export type Service = { kind: "online" | "personal" | "group"; title: string; body?: string; visible?: boolean };
export type Plan = { code: string; tier: string; title: string };
export type Content = {
  hero?: { eyebrow?: string; title?: string; subtitle?: string; cta_label?: string };
  about?: { title?: string; body?: string; approach?: string };
  services?: Service[]; contact?: { phone?: string; email?: string; instagram?: string; area?: string; hours?: string };
  seo?: { title?: string; description?: string }; photos?: { object: string; alt: string; slot: string }[]; sections?: string[];
};
export type Page = { published: false } | { published: true; version: number; content: Content; plans: Plan[] };

export async function load(): Promise<Page> {
  const storeDb = await requestDb();
  const { data, error } = await storeDb.rpc("landing_page_v1");
  if (error) throw new Error("landing_unavailable");
  return data as unknown as Page;
}

export function Photo({ img, sizes, priority, className = "" }: { img: L.Img; sizes: string; priority?: boolean; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={className} src={L.src(img)} srcSet={L.srcSet(img)} sizes={sizes} width={img.w} height={img.h} alt={img.alt}
    loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : undefined} decoding="async" />;
}

export function SiteHeader({ cta, home = false }: { cta: string; home?: boolean }) {
  const p = home ? "" : "/";
  const links = <>
    <a href={`${p}#sec-about`}>היכרות</a>
    <a href={`${p}#sec-tracks`}>מסלולים</a>
    <a href={`${p}#sec-fitcheck`}>למי מתאים</a>
    <a href={`${p}#sec-questionnaire`}>שאלון התאמה</a>
    <a href={`${p}#sec-faq`}>שאלות</a>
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

export function SiteFooter() {
  return (
    <footer className="lp-foot">
      <Wordmark size={22} />
      <nav aria-label="מידע משפטי" className="row"><Link href="/privacy">פרטיות</Link><Link href="/terms">תנאי שימוש</Link><Link href="/accessibility">נגישות</Link><Link href="/login">כניסה לחשבון</Link></nav>
      <p className="meta">וואטסאפ: <WaLink topic="general" className="lp-foot__wa"><bdi dir="ltr">{WHATSAPP.local.replace(/^(\d{3})(\d+)/, "$1-$2")}</bdi></WaLink> · © אור</p>
    </footer>
  );
}

