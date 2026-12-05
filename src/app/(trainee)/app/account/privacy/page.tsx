import Link from "next/link";
import { requireTrainee } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { formatShortDate } from "@/lib/dates";
import { PrivacyForm } from "../forms";

export const metadata = { title: "פרטיות והסכמות" };
const purposeLabel: Record<string, string> = { service_operation: "תפעול השירות", service_notifications: "הודעות שירות", local_measurement: "מדידה מקומית לשיפור המוצר", marketing_email: "דיוור באימייל", marketing_sms: "הודעות SMS שיווקיות", marketing_whatsapp: "הודעות וואטסאפ שיווקיות", product_research: "מחקר מוצר", testimonial_media: "שימוש בתמונות להמלצות" };
const reqState: Record<string, string> = { submitted: "התקבלה", in_review: "בטיפול", approved: "אושרה", rejected: "נדחתה", completed: "הושלמה", withdrawn: "בוטלה" };
const reqKind: Record<string, string> = { access: "עיון", export: "עותק", correction: "תיקון", deletion: "מחיקה", restriction: "הגבלה", objection: "התנגדות" };

/** Consents, privacy requests and legal links live here, off the main account page (Or's feedback), still one tap away. */
export default async function PrivacyAndConsents() {
  await requireTrainee();
  const supabase = await supabaseServer();
  const [consents, reqs] = await Promise.all([supabase.rpc("my_consents_v1", {}), supabase.rpc("my_privacy_requests_v1", {})]);
  const cs = (consents.data ?? []) as { purpose: string; category: string; active: boolean; decision: string | null }[];
  const rs = (reqs.data ?? []) as { id: string; kind: string; state: string; submitted_at?: string; created_at?: string }[];
  return (
    <div className="stack" style={{ gap: 20, maxWidth: 860, marginInline: "auto", width: "100%" }}>
      <header className="page-head"><div><Link className="meta" href="/app/account">← חזרה לחשבון</Link><h1>פרטיות והסכמות</h1><p>מה נשמר עליך, אילו שימושים אישרת, ובקשות לעיון, עותק או מחיקה.</p></div></header>
      <section className="panel stack" aria-labelledby="c-t"><div className="panel-title"><h2 id="c-t">הסכמות</h2></div>
        <ul className="list">{cs.map((c) => <li key={c.purpose} className="spread" style={{ padding: "10px 0", borderTop: "1px solid var(--line)" }}><span>{purposeLabel[c.purpose] ?? c.purpose}</span><span className="meta">{c.category === "essential" ? "חלק מהשירות" : !c.active ? "לא פעיל — ממתין לאישור מדיניות" : c.decision === "granted" ? "מאושר" : "לא מאושר"}</span></li>)}</ul>
        <p className="meta">שימושים שיווקיים ומחקריים כבויים כברירת מחדל, ואינם זמינים עד שהמדיניות שלהם תאושר משפטית.</p>
      </section>
      <section className="panel stack" aria-labelledby="p-t"><div className="panel-title"><h2 id="p-t">בקשות פרטיות</h2><span className="row" style={{ gap: 12 }}><Link className="meta" href="/privacy">מדיניות הפרטיות</Link><Link className="meta" href="/terms">תקנון</Link></span></div>
        {rs.length > 0 && <ul className="list">{rs.map((r) => <li key={r.id} className="spread" style={{ padding: "8px 0" }}><span>בקשת {reqKind[r.kind] ?? r.kind}</span><span className="meta">{reqState[r.state] ?? r.state}{(r.submitted_at ?? r.created_at) ? ` · ${formatShortDate((r.submitted_at ?? r.created_at)!)}` : ""}</span></li>)}</ul>}
        <PrivacyForm />
      </section>
    </div>
  );
}
