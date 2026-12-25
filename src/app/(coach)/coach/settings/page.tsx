import Link from "next/link";
import { redirect } from "next/navigation";
import { Icon } from "@/components/ui/icons";
import { requireCoach } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { remindersNow } from "./reminders";
import { trackingNow } from "./tracking";
import { OldAnchor } from "./old-anchor";
import { sections, type Section } from "./sections";

export const metadata = { title: "הגדרות" };
type Now = { version: number | null; quiet: { start?: string; end?: string } | null; business: string | null; leads: number };
const from: Record<string, Section["key"]> = { stage: "leads", leads: "leads", booking: "booking", history: "booking", catalog: "prices", privacyQueue: "privacy", website: "business" };

/** One short list. Each line says what holds now, and the page behind it changes it. */
export default async function Settings({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const s = await requireCoach();
  const sp = await searchParams;
  const old = Object.keys(from).find((k) => typeof sp[k] === "string");
  if (old) redirect(`/coach/settings/${from[old]}?${new URLSearchParams(Object.entries(sp).filter((x): x is [string, string] => typeof x[1] === "string"))}`);
  const now = s.caps.owner ? await asUser(async (db) => (await db.query<Now>(`
    select (or_private.setting_page('booking',0)->'current'->>'version')::int as version,
      or_private.setting_page('notifications',0)->'current'->'settings'->'quiet_hours' as quiet,
      or_private.setting_page('profile',0)->'current'->'settings'->>'business_name' as business,
      (landing_leads_v1('new',0,1)->>'total')::int as leads`)).rows[0]).catch(() => null) : null;
  const mine = await asUser(async (db) => ({ reminders: await remindersNow(db), tracking: await trackingNow(db) })).catch(() => ({}));
  const value: Partial<Record<Section["key"], React.ReactNode>> = { ...mine, ...(now ? {
    booking: now.version ? <>גרסה <bdi className="num">{now.version}</bdi> בתוקף</> : "כללי ברירת המחדל",
    alerts: <>שעות שקט <bdi className="num">{now.quiet?.start ?? "22:00"}–{now.quiet?.end ?? "08:00"}</bdi></>,
    business: now.business && <bdi>{now.business}</bdi>,
    leads: now.leads ? <b>{now.leads === 1 ? "פנייה חדשה" : `${now.leads} פניות חדשות`}</b> : "אין פניות חדשות",
  } : {}) };
  return (
    <div className="stack" style={{ gap: 20, maxWidth: 720, marginInline: "auto", width: "100%" }}>
      <OldAnchor />
      <header className="page-head"><div><h1>הגדרות</h1></div></header>
      <nav className="morepanel" aria-label="נושאי ההגדרות">
        {sections.filter((x) => s.caps.owner || !x.owner).map((x) => <Link key={x.key} href={`/coach/settings/${x.key}`}><Icon name={x.icon} /><span>{x.title}<small className="meta">{value[x.key] || x.about}</small></span></Link>)}
        <Link href="/coach/account"><Icon name="user" /><span>החשבון שלי<small className="meta">שם, אימייל, סיסמה, אימות דו־שלבי ומכשירים מחוברים</small></span></Link>
      </nav>
    </div>
  );
}
