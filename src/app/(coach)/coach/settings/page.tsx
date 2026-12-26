import Link from "next/link";
import { redirect } from "next/navigation";
import { Icon } from "@/components/ui/icons";
import { requireCoach } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { remindersNow } from "./reminders";
import { trackingNow } from "./tracking";
import { OldAnchor } from "./old-anchor";
import { closedNow } from "./closed";
import { hoursNow } from "./hours";
import { movesNow } from "./moves";
import { sections, type Section } from "./sections";
import { pricesNow } from "./prices";
import { trainingNow } from "./training";

export const metadata = { title: "הגדרות" };
const from: Record<string, Section["key"]> = { stage: "leads", leads: "leads", booking: "moves", history: "moves", catalog: "prices", privacyQueue: "privacy" };

/** One short list. Each line says what holds now, and the page behind it changes it. */
export default async function Settings({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const s = await requireCoach();
  const sp = await searchParams;
  const old = Object.keys(from).find((k) => typeof sp[k] === "string");
  if (old) redirect(`/coach/settings/${from[old]}?${new URLSearchParams(Object.entries(sp).filter((x): x is [string, string] => typeof x[1] === "string"))}`);
  const [mine, training, own] = await Promise.all([
    asUser(async (db) => {
      const [reminders, tracking] = await Promise.all([remindersNow(db), trackingNow(db)]);
      return { reminders, tracking };
    }).catch(() => ({})),
    trainingNow().catch(() => null),
    s.caps.owner ? asUser(async (db) => {
      const [hours, moves, closed, prices] = await Promise.all([hoursNow(db), movesNow(db), closedNow(db), pricesNow(db)]);
      return { hours, moves, closed, prices };
    }).catch(() => ({})) : {},
  ]);
  const value: Partial<Record<Section["key"], React.ReactNode>> = { ...mine, training, ...own };
  return (
    <div className="stack" style={{ gap: 20, maxWidth: 720, marginInline: "auto", width: "100%" }}>
      <OldAnchor />
      <header className="page-head"><div><h1>הגדרות</h1></div></header>
      <nav className="morepanel" aria-label="נושאי ההגדרות">
        {sections.filter((x) => !x.unlisted && (s.caps.owner || !x.owner)).map((x) => <Link key={x.key} href={`/coach/settings/${x.key}`}><Icon name={x.icon} /><span>{x.title}<small className="meta">{value[x.key] || x.about}</small></span></Link>)}
        <Link href="/coach/account"><Icon name="user" /><span>החשבון שלי<small className="meta">שם, אימייל, סיסמה, אימות דו־שלבי ומכשירים מחוברים</small></span></Link>
      </nav>
    </div>
  );
}
