import {BookingEditor,type BookingSnapshot} from "./booking";
import {Factor} from "./security";
import { LandingEditor,type Snapshot } from "./landing";
import { PolicyPreview } from "@/components/policy";
import { Training } from "./training";
import { Upload } from "@/components/media";
import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { formatShortDate, formatTime } from "@/lib/dates";
import { LeadActions, NameForm } from "./forms";

export const metadata = { title: "הגדרות" };
const closeReason: Record<string, string> = { joined: "הצטרפה", not_relevant: "לא רלוונטי", no_response: "אין מענה", duplicate: "פנייה כפולה", other: "אחר" };
const leadState: Record<string, string> = { new: "חדשה", contacted: "חזרתי אליה", closed: "נסגרה" };

export default async function Settings({searchParams}:{searchParams:Promise<{defaults?:string;website?:string;factor?:string;booking?:string}>}) {
  const s = await requireCoach();
  const storeDb = await requestDb();
  const [admin, leads, booking] = s.caps.owner ? await Promise.all([storeDb.rpc("landing_admin_v1", {}), storeDb.rpc("landing_leads_v1", { p_limit: 50 }), storeDb.rpc("business_settings_v1", { p_category: "booking" })]) : [null, null, null];
  const snapshot=admin?.data as unknown as Snapshot|null;
  const items = ((leads?.data as { items?: unknown[] } | null)?.items ?? []) as { id: string; name: string; status: string; contact: string; contact_kind: string; message: string | null; plan_code: string | null; created_at: string; close_reason: string | null }[];
  const bk = booking?.data as unknown as BookingSnapshot|null;
  return (
    <div className="stack" style={{ gap: 20, maxWidth: 980, marginInline: "auto", width: "100%" }}>
      <header className="page-head"><div><h1>הגדרות</h1><p>החשבון, דף הנחיתה והפניות שהגיעו ממנו.</p></div></header>
      <PolicyPreview/>
      <section className="panel stack" aria-labelledby="pf-t"><div className="panel-title"><h2 id="pf-t">החשבון</h2></div><NameForm current={s.displayName ?? ""} /></section>
      <Training status={(await searchParams).defaults}/>
      {s.caps.owner && <>
        <Factor verified={s.caps.step_up} failed={(await searchParams).factor==="failed"} owner={s.userId}/>
        <details className="panel"><summary>נכסים לאתר ולמאגר המקצועי</summary>
          <h3>תמונת אתר</h3><Upload kind="landing-media"/>
          <h3>סרטון הדגמה</h3><Upload kind="professional"/>
        </details>
        <section className="panel stack" aria-labelledby="lp-t"><div className="panel-title"><h2 id="lp-t">דף הנחיתה</h2><Link className="meta" href="/">לצפייה בדף</Link></div>
          {snapshot?<LandingEditor snapshot={snapshot} status={(await searchParams).website}/>:<p role="alert">טעינת הטיוטה נכשלה.</p>}</section>
        <section className="panel panel--flush" aria-labelledby="ld-t"><div className="panel-title" style={{ padding: "16px 16px 0" }}><h2 id="ld-t">פניות מדף הנחיתה</h2><span className="meta">{items.filter((x) => x.status === "new").length} חדשות</span></div>
          {items.length === 0 ? <p className="muted" style={{ padding: 16 }}>אין פניות.</p> : (
            <table className="dtable"><caption className="sr-only">פניות</caption><thead><tr><th scope="col">שם</th><th scope="col">דרך חזרה</th><th scope="col">התקבלה</th><th scope="col">מצב</th><th scope="col"><span className="sr-only">פעולות</span></th></tr></thead>
              <tbody>{items.map((l) => <tr key={l.id}><td><b><bdi>{l.name}</bdi></b>{l.message && <span className="meta" style={{ display: "block" }}>{l.message}</span>}</td><td data-label="דרך חזרה"><bdi className="ltr">{l.contact}</bdi></td>
                <td data-label="התקבלה"><bdi className="num">{formatShortDate(l.created_at)} {formatTime(l.created_at)}</bdi></td><td data-label="מצב">{leadState[l.status] ?? l.status}{l.close_reason ? ` · ${closeReason[l.close_reason] ?? l.close_reason}` : ""}</td><td><LeadActions id={l.id} status={l.status} /></td></tr>)}</tbody></table>
          )}
        </section>
        <section className="panel stack" aria-labelledby="bk-t"><div className="panel-title"><h2 id="bk-t">מדיניות הזמנות</h2></div>
          {bk?.current ? <p>גרסה <bdi className="num">{bk.current.version}</bdi> בתוקף מ־<bdi className="num">{formatShortDate(bk.current.effective_from)}</bdi>.</p> : <p className="muted">לא פורסמה מדיניות הזמנות; חלים כללי ברירת המחדל של השרת (בלי חלונות ביטול או הזזה).</p>}
          {bk?<BookingEditor snapshot={bk} status={(await searchParams).booking}/>:<p role="alert">לא ניתן לטעון את הגדרות ההזמנות.</p>}</section>
      </>}
    </div>
  );
}
