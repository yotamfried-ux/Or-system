import Link from "next/link";
import { requireTrainee } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { tierLabel } from "@/lib/clients";
import { formatShortDate } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { CancellationButton, PrivacyForm } from "./forms";

export const metadata = { title: "חשבון" };
const purposeLabel: Record<string, string> = { service_operation: "תפעול השירות", service_notifications: "הודעות שירות", local_measurement: "מדידה מקומית לשיפור המוצר", marketing_email: "דיוור באימייל", marketing_sms: "הודעות SMS שיווקיות", marketing_whatsapp: "הודעות וואטסאפ שיווקיות", product_research: "מחקר מוצר", testimonial_media: "שימוש בתמונות להמלצות" };
const reqState: Record<string, string> = { submitted: "התקבלה", in_review: "בטיפול", approved: "אושרה", rejected: "נדחתה", completed: "הושלמה", withdrawn: "בוטלה" };
const reqKind: Record<string, string> = { access: "עיון", export: "עותק", correction: "תיקון", deletion: "מחיקה", restriction: "הגבלה", objection: "התנגדות" };
const healthText: Record<string, string> = { current: "בתוקף", declaration_required: "עוד לא נחתמה", declaration_expired: "פג תוקף — נדרש חידוש", clearance_required: "נדרש אישור רפואי", clearance_under_review: "אישור רפואי בבדיקה", clearance_expired: "האישור הרפואי פג" };

export default async function Account() {
  const s = await requireTrainee();
  const supabase = await supabaseServer();
  const [mem, consents, reqs, health] = await Promise.all([
    s.relationshipId ? supabase.rpc("membership_summary_v1", { p_relationship_id: s.relationshipId }) : Promise.resolve({ data: null, error: null }),
    supabase.rpc("my_consents_v1", {}),
    supabase.rpc("my_privacy_requests_v1", {}),
    s.relationshipId ? supabase.rpc("health_status_v1", { p_relationship_id: s.relationshipId }) : Promise.resolve({ data: null, error: null }),
  ]);
  const m = (mem.error ? null : mem.data) as null | { id: string; tier: string; status: string; starts_on: string; ends_on: string; revision: number; remaining_days: number; remaining_sessions: number | null; cancellation_requested_on?: string | null; cancellation_deadline: string | null };
  const pendingCancel = !!(m && (m as { cancellation_requested_on?: string | null }).cancellation_requested_on);
  const cs = (consents.data ?? []) as { purpose: string; category: string; active: boolean; decision: string | null }[];
  const rs = (reqs.data ?? []) as { id: string; kind: string; state: string; submitted_at?: string; created_at?: string }[];
  const hs = (health.data as { state?: string; expires_on?: string } | null);
  return (
    <div className="stack" style={{ gap: 20, maxWidth: 860 }}>
      <header className="page-head"><div><h1>חשבון</h1><p><bdi>{s.displayName ?? ""}</bdi></p></div><form action="/auth/signout" method="post"><button className="btn btn--quiet" type="submit"><Icon name="logout" />יציאה</button></form></header>

      <section className="panel stack" aria-labelledby="m-t"><div className="panel-title"><h2 id="m-t">המסגרת שלי</h2></div>
        {m ? <>
          <p><b>{tierLabel[m.tier] ?? m.tier}</b> · <bdi className="num">{m.starts_on.split("-").reverse().join(".")}–{m.ends_on.split("-").reverse().join(".")}</bdi> · נותרו <bdi className="num">{m.remaining_days}</bdi> ימים{m.remaining_sessions !== null ? <> · <bdi className="num">{m.remaining_sessions}</bdi> מפגשים</> : null}</p>
          {pendingCancel && <p className="banner banner--info" role="status">נשלחה בקשה לסיום המסגרת{m.cancellation_deadline ? ` · מועד ההודעה לפי התקנון: ${m.cancellation_deadline.split("-").reverse().join(".")}` : ""}.</p>}
          <div className="row"><CancellationButton id={m.id} revision={m.revision} pending={pendingCancel} deadline={m.cancellation_deadline} /></div>
          <p className="meta">הקפאה, שינוי מסלול וחידוש נעשים מול אור.</p>
        </> : <p className="muted">אין מסגרת פעילה כרגע.</p>}
      </section>

      <section className="panel stack" aria-labelledby="h-t"><div className="panel-title"><h2 id="h-t">הצהרת בריאות</h2></div>
        <p>מצב: <b>{healthText[hs?.state ?? ""] ?? "לא ידוע"}</b>{hs?.expires_on ? <> · בתוקף עד <bdi className="num">{hs.expires_on.split("-").reverse().join(".")}</bdi></> : null}</p>
        {(hs?.state === "declaration_expired" || hs?.state === "declaration_required") && <Link className="btn btn--primary" style={{ justifySelf: "start" }} href="/app/account/health">לחתימה על הצהרה</Link>}
      </section>

      <section className="panel stack" aria-labelledby="c-t"><div className="panel-title"><h2 id="c-t">הסכמות</h2></div>
        <ul className="list">{cs.map((c) => <li key={c.purpose} className="spread" style={{ padding: "10px 0", borderTop: "1px solid var(--line)" }}><span>{purposeLabel[c.purpose] ?? c.purpose}</span><span className="meta">{c.category === "essential" ? "חלק מהשירות" : !c.active ? "לא פעיל — ממתין לאישור מדיניות" : c.decision === "granted" ? "מאושר" : "לא מאושר"}</span></li>)}</ul>
        <p className="meta">שימושים שיווקיים ומחקריים כבויים כברירת מחדל, ואינם זמינים עד שהמדיניות שלהם תאושר משפטית.</p>
      </section>

      <section className="panel stack" aria-labelledby="p-t"><div className="panel-title"><h2 id="p-t">פרטיות ומידע</h2><Link className="meta" href="/privacy">מדיניות הפרטיות</Link></div>
        {rs.length > 0 && <ul className="list">{rs.map((r) => <li key={r.id} className="spread" style={{ padding: "8px 0" }}><span>בקשת {reqKind[r.kind] ?? r.kind}</span><span className="meta">{reqState[r.state] ?? r.state}{(r.submitted_at ?? r.created_at) ? ` · ${formatShortDate((r.submitted_at ?? r.created_at)!)}` : ""}</span></li>)}</ul>}
        <PrivacyForm />
      </section>
    </div>
  );
}
