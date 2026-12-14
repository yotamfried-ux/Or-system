import {BookingEditor,type BookingSnapshot} from "./booking";
import { Icon } from "@/components/ui/icons";
import { LandingEditor,type Snapshot } from "./landing";
import { PolicyPreview } from "@/components/policy";
import { Training } from "./training";
import { Upload } from "@/components/media";
import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { formatShortDate, formatTime, localDate } from "@/lib/dates";
import { LeadActions } from "./forms";
import { BusinessProfileForm, NotificationPrefsForm, ProductIntelligencePanel, type BusinessSettingSnap } from "./owner-hub";

export const metadata = { title: "הגדרות" };
const closeReason: Record<string, string> = { joined: "הצטרפה", not_relevant: "לא רלוונטי", no_response: "אין מענה", duplicate: "פנייה כפולה", other: "אחר" };
const leadState: Record<string, string> = { new: "חדשה", contacted: "חזרתי אליה", closed: "נסגרה" };

export default async function Settings({searchParams}:{searchParams:Promise<{defaults?:string;website?:string;factor?:string;booking?:string}>}) {
  const s = await requireCoach();
  const storeDb = await requestDb();
  const today = localDate(new Date());
  const [admin, leads, booking, profileSet, notifSet, plansRes, piCtrlRes, piPrevRes, privQueueRes, termsRes, privacyRes] = s.caps.owner
    ? await Promise.all([
        storeDb.rpc("landing_admin_v1", {}),
        storeDb.rpc("landing_leads_v1", { p_limit: 50 }),
        storeDb.rpc("business_settings_v1", { p_category: "booking" }),
        storeDb.rpc("business_settings_v1", { p_category: "profile" }),
        storeDb.rpc("business_settings_v1", { p_category: "notifications" }),
        storeDb.rpc("list_plans_v1", {}),
        storeDb.rpc("pi_controls_v1"),
        storeDb.rpc("pi_preview_v1", { p_window_start: new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1)).toISOString().slice(0, 10) }),
        storeDb.rpc("privacy_request_queue_v1", { p_open_only: false }),
        storeDb.rpc("published_content_v1", { p_kind: "terms" }),
        storeDb.rpc("published_content_v1", { p_kind: "privacy" }),
      ])
    : [null, null, null, null, null, null, null, null, null, null, null];
  const snapshot=admin?.data as unknown as Snapshot|null;
  const items = ((leads?.data as { items?: unknown[] } | null)?.items ?? []) as { id: string; name: string; status: string; contact: string; contact_kind: string; message: string | null; plan_code: string | null; created_at: string; close_reason: string | null }[];
  const bk = booking?.data as unknown as BookingSnapshot|null;
  const plans = (plansRes?.data ?? []) as { id: string; title: string; tier: string; state: string; price_minor: number; currency: string; contract_months: number; session_count: number | null; effective_from: string }[];
  const privQueue = (privQueueRes?.data ?? []) as { id: string; request_type: string; status: string; created_at: string }[];
  return (
    <div className="stack" style={{ gap: 20, maxWidth: 980, marginInline: "auto", width: "100%" }}>
      <header className="page-head"><div><h1>הגדרות</h1><p>הגדרות העסק: דף הנחיתה, הפניות שהגיעו ממנו ומדיניות ההזמנות.</p></div></header>
      <PolicyPreview/>
      <Link href="/coach/account" className="panel acct-link"><span><b>החשבון שלי</b><span className="meta">שם, אימייל, סיסמה, אימות דו-שלבי ומכשירים מחוברים</span></span><Icon name="arrow" /></Link>
      <Training status={(await searchParams).defaults}/>
      {s.caps.owner && <>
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

        <section className="panel stack" aria-labelledby="bp-t">
          <div className="panel-title"><h2 id="bp-t">פרופיל עסקי, שפה ואזור זמן</h2></div>
          <BusinessProfileForm snap={(profileSet?.data ?? null) as BusinessSettingSnap | null} />
        </section>

        <section className="panel stack" aria-labelledby="nt-t">
          <div className="panel-title"><h2 id="nt-t">העדפות התראה ושעות שקט</h2></div>
          <NotificationPrefsForm snap={(notifSet?.data ?? null) as BusinessSettingSnap | null} />
        </section>

        <section className="panel stack" aria-labelledby="cat-t">
          <div className="panel-title"><h2 id="cat-t">קטלוג מסלולים ומדיניות גרסאות ({plans.length})</h2></div>
          {plans.length === 0 ? <p className="meta">אין תוכניות בקטלוג.</p> : (
            <div style={{ overflowX: "auto" }}>
              <table className="dtable">
                <thead><tr><th>מסלול</th><th>רמה</th><th>מצב</th><th>מחיר</th><th>חודשים</th><th>מפגשים</th><th>בתוקף מ-</th></tr></thead>
                <tbody>
                  {plans.map((pl) => (
                    <tr key={pl.id}>
                      <td>{pl.title}</td><td>{pl.tier}</td><td>{pl.state}</td>
                      <td className="num">{new Intl.NumberFormat("he-IL", { style: "currency", currency: pl.currency || "ILS", maximumFractionDigits: 0 }).format(pl.price_minor / 100)}</td>
                      <td className="num">{pl.contract_months}</td><td className="num">{pl.session_count ?? "ללא הגבלה"}</td><td className="num">{pl.effective_from}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel stack" aria-labelledby="leg-t">
          <div className="panel-title"><h2 id="leg-t">מסמכים משפטיים, פרטיות והסכמות</h2></div>
          <div className="tiles">
            <div className="tile"><span>תנאי שימוש בתוקף</span><b>{(termsRes?.data as { version?: number } | null)?.version ? `גרסה ${(termsRes?.data as { version: number }).version}` : "ברירת מחדל"}</b></div>
            <div className="tile"><span>מדיניות פרטיות בתוקף</span><b>{(privacyRes?.data as { version?: number } | null)?.version ? `גרסה ${(privacyRes?.data as { version: number }).version}` : "ברירת מחדל"}</b></div>
            <div className="tile"><span>פניות פרטיות וזכויות</span><b className="num">{privQueue.length}</b></div>
          </div>
        </section>

        <section className="panel stack" aria-labelledby="pi-t">
          <div className="panel-title"><h2 id="pi-t">Product Intelligence ובקרת טלמטריה</h2></div>
          <ProductIntelligencePanel
            controls={(piCtrlRes?.data ?? null) as Parameters<typeof ProductIntelligencePanel>[0]["controls"]}
            preview={(piPrevRes?.data ?? null) as Parameters<typeof ProductIntelligencePanel>[0]["preview"]}
            today={today}
          />
        </section>
      </>}
    </div>
  );
}
