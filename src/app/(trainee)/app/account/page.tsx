import { PolicyPreview } from "@/components/policy";
import { Guide } from "@/components/guide";
import Link from "next/link";
import { signOutAction } from "@/app/(auth)/actions";
import { requireTrainee } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { tierLabel } from "@/lib/clients";
import { Icon } from "@/components/ui/icons";
import { CancellationButton } from "./forms";
import { UpgradeOptions, type UpgradeOption } from "./upgrade";

export const metadata = { title: "חשבון" };
const healthText: Record<string, string> = { current: "בתוקף", declaration_required: "עוד לא נחתמה", declaration_expired: "פג תוקף — נדרש חידוש", clearance_required: "נדרש אישור רפואי", clearance_under_review: "אישור רפואי בבדיקה", clearance_expired: "האישור הרפואי פג" };

export default async function Account() {
  const s = await requireTrainee();
  const storeDb = await requestDb();
  const [mem, landing, health] = await Promise.all([
    s.relationshipId ? storeDb.rpc("membership_summary_v1", { p_relationship_id: s.relationshipId }) : Promise.resolve({ data: null, error: null }),
    storeDb.rpc("landing_page_v1"),
    s.relationshipId ? storeDb.rpc("health_status_v1", { p_relationship_id: s.relationshipId }) : Promise.resolve({ data: null, error: null }),
  ]);
  const m = (mem.error ? null : mem.data) as null | { id: string; tier: string; status: string; starts_on: string; ends_on: string; revision: number; remaining_days: number; remaining_sessions: number | null; cancellation_requested_on?: string | null; cancellation_deadline: string | null };
  const pendingCancel = !!(m && (m as { cancellation_requested_on?: string | null }).cancellation_requested_on);
  const lp = (landing.error ? null : landing.data) as null | { published?: boolean; plans?: { code: string; tier: string; title: string; contract_months: number; session_count?: number; response_cadence?: string }[] };
  const options: UpgradeOption[] = (lp?.published ? lp.plans ?? [] : []).filter((p) => p.tier !== m?.tier).map((p) => ({ code: p.code, title: p.title,
    detail: [`${p.contract_months} חודשים`, p.session_count ? `${p.session_count} מפגשים` : null, p.response_cadence && !p.response_cadence.includes("[") ? p.response_cadence : null].filter(Boolean).join(" · ") }));
  const hs = (health.data as { state?: string; expires_on?: string } | null);
  return (
    <div className="stack" style={{ gap: 20, maxWidth: 860, marginInline: "auto", width: "100%" }}>
      <header className="page-head"><div><h1>חשבון</h1><p><bdi>{s.displayName ?? ""}</bdi></p></div><form action={signOutAction}><button className="btn btn--quiet" type="submit"><Icon name="logout" />יציאה</button></form></header>
      <PolicyPreview/>

      <Guide start="help" tier={m?.tier??null} name={s.displayName?.split(" ")[0]??""}/>
      <section className="panel stack" aria-labelledby="m-t"><div className="panel-title"><h2 id="m-t">המסגרת שלי</h2></div>
        {m ? <>
          <p><b>{tierLabel[m.tier] ?? m.tier}</b> · <bdi className="num">{m.starts_on.split("-").reverse().join(".")}–{m.ends_on.split("-").reverse().join(".")}</bdi> · נותרו <bdi className="num">{m.remaining_days}</bdi> ימים{m.remaining_sessions !== null ? <> · <bdi className="num">{m.remaining_sessions}</bdi> מפגשים</> : null}</p>
          {pendingCancel && <p className="banner banner--info" role="status">נשלחה בקשה לסיום המסגרת{m.cancellation_deadline ? ` · מועד ההודעה לפי התקנון: ${m.cancellation_deadline.split("-").reverse().join(".")}` : ""}.</p>}
          <p className="meta">הקפאה וחידוש נעשים מול אור.</p>
        </> : <p className="muted">אין מסגרת פעילה כרגע.</p>}
      </section>

      {s.relationshipId && options.length > 0 && <section className="panel stack" aria-labelledby="u-t"><div className="panel-title"><h2 id="u-t">שדרוג או שינוי מסלול</h2></div>
        <p className="muted">בוחרים מסלול ואור מקבלת בקשה בצ׳אט. שום חיוב לא מתבצע מכאן; השינוי נכנס לתוקף רק אחרי שיחה ואישור.</p>
        <UpgradeOptions relationshipId={s.relationshipId} options={options} />
      </section>}

      <section className="panel stack" aria-labelledby="h-t"><div className="panel-title"><h2 id="h-t">הצהרת בריאות</h2></div>
        <p>מצב: <b>{healthText[hs?.state ?? ""] ?? "לא ידוע"}</b>{hs?.expires_on ? <> · בתוקף עד <bdi className="num">{hs.expires_on.split("-").reverse().join(".")}</bdi></> : null}</p>
        {(hs?.state === "declaration_expired" || hs?.state === "declaration_required") && <Link className="btn btn--primary" style={{ justifySelf: "start" }} href="/app/account/health">לחתימה על הצהרה</Link>}
      </section>

      <nav className="panel acc-links" aria-label="עוד בחשבון">
        <Link href="/app/account/privacy"><span><b>פרטיות והסכמות</b><span className="meta">הסכמות, בקשות עיון ומחיקה, מדיניות ותקנון</span></span><Icon name="back" size={18} /></Link>
        {m && <div className="acc-cancel"><span className="meta">רוצים לסיים את המסגרת?</span><CancellationButton id={m.id} revision={m.revision} pending={pendingCancel} deadline={m.cancellation_deadline} /></div>}
      </nav>
    </div>
  );
}
