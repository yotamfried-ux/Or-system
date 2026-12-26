import { PageTitle } from "@/components/ui/page-title";
import {Choice,type Purpose} from "./choice";
import Link from "next/link";
import { requireTrainee } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { formatShortDate } from "@/lib/dates";
import { PrivacyForm, WithdrawRequest } from "../forms";

export const metadata = { title: "פרטיות והסכמות" };
const purposeLabel: Record<string, string> = { service_operation: "תפעול השירות", service_notifications: "הודעות שירות", local_measurement: "מדידה מקומית לשיפור המוצר", marketing_email: "דיוור באימייל", marketing_sms: "הודעות SMS שיווקיות", marketing_whatsapp: "הודעות וואטסאפ שיווקיות", product_research: "מחקר מוצר", testimonial_media: "שימוש בתמונות להמלצות" };
const reqState: Record<string, string> = { submitted: "התקבלה", in_review: "בטיפול", approved: "אושרה", rejected: "נדחתה", fulfilled: "הושלמה", withdrawn: "בוטלה" };
const reqKind: Record<string, string> = { access: "עיון", export: "עותק", correction: "תיקון", deletion: "מחיקה", restriction: "הגבלה", objection: "התנגדות" };

/** Consents, privacy requests and legal links live here, off the main account page (Or's feedback), still one tap away. */
export default async function PrivacyAndConsents() {
  await requireTrainee();
  const storeDb = await requestDb();
  const [consents, reqs] = await Promise.all([storeDb.rpc("my_consents_v1", {}), storeDb.rpc("my_privacy_requests_v1", {})]);
  const cs = (consents.data ?? []) as Purpose[];
  const rs = (reqs.data ?? []) as { id: string; kind: string; state: string; submitted_at?: string; created_at?: string }[];
  return (
    <div className="stack" style={{ gap: 20, maxWidth: 860, marginInline: "auto", width: "100%" }}>
      <header className="page-head"><div><PageTitle parent="/app/account">פרטיות והסכמות</PageTitle><p>מה נשמר עליך, אילו שימושים אישרת, ובקשות לעיון, עותק או מחיקה.</p></div></header>
      <section className="panel stack" aria-labelledby="c-t"><div className="panel-title"><h2 id="c-t">הסכמות</h2></div>
        <p className="meta">כל בחירה היא נפרדת. אפשר לבטל הסכמה לשימוש רשות בכל עת בלי לפגוע בשירות האימון.</p>
        {consents.error?<p role="alert">לא ניתן לקרוא את ההסכמות כרגע. נסו לרענן את העמוד.</p>:
          <ul className="list">{cs.map(c=><Choice key={c.purpose} value={c} label={purposeLabel[c.purpose]??c.purpose}/>)}</ul>}
      </section>
      <section className="panel stack" aria-labelledby="p-t"><div className="panel-title"><h2 id="p-t">בקשות פרטיות</h2><span className="row" style={{ gap: 12 }}><Link className="meta" href="/privacy">מדיניות הפרטיות</Link><Link className="meta" href="/terms">תקנון</Link></span></div>
        {rs.length > 0 && <ul className="list">{rs.map((r) => <li key={r.id} className="spread" style={{ padding: "8px 0", flexWrap: "wrap" }}><span>בקשת {reqKind[r.kind] ?? r.kind}</span><span className="meta">{reqState[r.state] ?? r.state}{(r.submitted_at ?? r.created_at) ? ` · ${formatShortDate((r.submitted_at ?? r.created_at)!)}` : ""}</span>
          {(r.state === "submitted" || r.state === "in_review") && <WithdrawRequest id={r.id} label={`בקשת ${reqKind[r.kind] ?? r.kind}`} />}</li>)}</ul>}
        <PrivacyForm />
      </section>
    </div>
  );
}
