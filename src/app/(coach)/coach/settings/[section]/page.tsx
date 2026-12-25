import { notFound } from "next/navigation";
import {asUser} from "@/server/trainee";
import {Catalog,PrivacyQueue} from "../owner-console";
import {BookingEditor,type BookingSnapshot} from "../booking";
import { LandingEditor,type Snapshot } from "../landing";
import { PolicyPreview } from "@/components/policy";
import { Training } from "../training";
import { RemindersSection } from "../reminders";
import { TrackingSection } from "../tracking";
import { Upload } from "@/components/media";
import Link from "next/link";
import { LeadContact } from "../lead-contact";
import { requireCoach } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { formatShortDate, formatTime, localDate } from "@/lib/dates";
import { LeadActions } from "../forms";
import { BusinessProfileForm, NotificationPrefsForm, ProductIntelligencePanel, type BusinessSettingSnap } from "../owner-hub";
import { sections, type Section } from "../sections";

type Query = {catalog?:string;privacyQueue?:string;website?:string;leads?:string;stage?:string;history?:string;booking?:string};
type Props = {params:Promise<{section:string}>;searchParams:Promise<Query>};
const closeReason: Record<string, string> = { joined: "הצטרפה", not_relevant: "לא רלוונטי", no_response: "אין מענה", duplicate: "פנייה כפולה", other: "אחר" };
const leadState: Record<string, string> = { new: "חדשה", contacted: "חזרתי אליה", closed: "נסגרה" };
const known = (key:string): Section|undefined => sections.find(x=>x.key===key);
const setting=(category:string,offset=0)=>asUser(async db=>
  (await db.query("select or_private.setting_page($1,$2) data",[category,offset])).rows[0]
).catch(()=>null);

export async function generateMetadata({params}:Props) { return {title:known((await params).section)?.title??"הגדרות"}; }

export default async function SettingsSection({params,searchParams}:Props) {
  const s = await requireCoach();
  const section=known((await params).section);
  if(!section || (section.owner && !s.caps.owner)) notFound();
  const sp=await searchParams;
  return (
    <div className="stack" style={{ gap: 20, maxWidth: 980, marginInline: "auto", width: "100%" }}>
      <header className="page-head"><div><p className="meta"><Link href="/coach/settings">הגדרות</Link></p><h1>{section.title}</h1></div></header>
      {section.key==="training" && <Training/>}
      {section.key==="reminders" && <RemindersSection/>}
      {section.key==="tracking" && <TrackingSection/>}
      {section.key==="booking" && <Booking sp={sp}/>}
      {section.key==="prices" && <Catalog today={localDate(new Date())} current={sp.catalog}/>}
      {section.key==="business" && <Business sp={sp}/>}
      {section.key==="alerts" && <Alerts/>}
      {section.key==="leads" && <Leads sp={sp}/>}
      {section.key==="privacy" && <Privacy sp={sp}/>}
    </div>
  );
}

async function Booking({sp}:{sp:Query}) {
  const raw=sp.history;
  const history=typeof raw==="string"&&/^[1-9]\d{0,5}$/.test(raw)?Number(raw):1;
  const booking=await setting("booking",(history-1)*10);
  const bk = booking?.data as unknown as BookingSnapshot|null;
  return (
        <section className="panel stack" aria-labelledby="bk-t"><div className="panel-title"><h2 id="bk-t">מדיניות הזמנות</h2></div>
          {bk?.current?.effective_from ? <p>גרסה <bdi className="num">{bk.current.version}</bdi> בתוקף מ־<bdi className="num">{formatShortDate(bk.current.effective_from)}</bdi>.</p> : <p className="muted">טרם נכנסה לתוקף מדיניות הזמנות. חלים כללי ברירת המחדל של השרת (בלי חלונות ביטול או הזזה).</p>}
          {bk?<BookingEditor snapshot={bk} page={history} status={sp.booking}/>:<p role="alert">לא ניתן לטעון את הגדרות ההזמנות.</p>}</section>
  );
}

async function Business({sp}:{sp:Query}) {
  const db=await requestDb();
  const [admin,profileSet]=await Promise.all([db.rpc("landing_admin_v1", {}),setting("profile")]);
  const snapshot=admin?.data as unknown as Snapshot|null;
  return (
      <>
        <section className="panel stack" aria-labelledby="bp-t">
          <div className="panel-title"><h2 id="bp-t">פרופיל עסקי, שפה ואזור זמן</h2></div>
          {profileSet?.data ? <BusinessProfileForm snap={profileSet.data as unknown as BusinessSettingSnap} /> : <p role="alert">טעינת ההגדרות נכשלה. יש לרענן את הדף.</p>}
        </section>
        <details className="panel"><summary>נכסים לאתר ולמאגר המקצועי</summary>
          <h3>תמונת אתר</h3><Upload kind="landing-media"/>
          <h3>סרטון הדגמה</h3><Upload kind="professional"/>
        </details>
        <section className="panel stack" aria-labelledby="lp-t"><div className="panel-title"><h2 id="lp-t">דף הנחיתה</h2><Link className="meta" href="/">לצפייה בדף</Link></div>
          {snapshot?<LandingEditor snapshot={snapshot} status={sp.website}/>:<p role="alert">טעינת הטיוטה נכשלה.</p>}</section>
      </>
  );
}

async function Alerts() {
  const notifSet=await setting("notifications");
  return (
        <section className="panel stack" aria-labelledby="nt-t">
          <div className="panel-title"><h2 id="nt-t">העדפות התראה ושעות שקט</h2></div>
          {notifSet?.data ? <NotificationPrefsForm snap={notifSet.data as unknown as BusinessSettingSnap} /> : <p role="alert">טעינת ההגדרות נכשלה. יש לרענן את הדף.</p>}
        </section>
  );
}

async function Leads({sp}:{sp:Query}) {
  const leadPage=typeof sp.leads==="string"&&/^[1-9]\d{0,6}$/.test(sp.leads)?Number(sp.leads):1;
  const stage=typeof sp.stage==="string"&&Object.hasOwn(leadState,sp.stage)?sp.stage:"";
  function leadUrl(page:number,filter=stage) {
    return "/coach/settings/leads?"+new URLSearchParams({leads:String(page),stage:filter})+"#ld-t";
  }
  const leads=await (await requestDb()).rpc("landing_leads_v1", { p_limit:25,p_offset:(leadPage-1)*25,...(stage?{p_status:stage}:{}) });
  const leadData=leads?.data as {total:number;counts:Record<string,number>;items:unknown[]}|null;
  const items = (leadData?.items ?? []) as { id: string; status_changed_at:string|null; name: string; status: string; contact: string; contact_kind: string; message: string | null; plan_code: string | null; created_at: string; close_reason: string | null }[];
  return (
        <section className="panel panel--flush" aria-labelledby="ld-t"><div className="panel-title" style={{ padding: "16px 16px 0" }}><h2 id="ld-t">פניות מדף הנחיתה</h2>{leadData&&<span className="meta">{leadData.counts.new} חדשות</span>}</div>
          {!leadData?<p role="alert">טעינת הפניות נכשלה. אפשר לרענן כדי לנסות שוב.</p>:<>
          <nav aria-label="סינון פניות" className="row" style={{padding:16,flexWrap:"wrap"}}>
            <Link href={leadUrl(1,"")} aria-current={!stage?"page":undefined}>כל הפניות</Link>
            {Object.entries(leadState).map(([key,label])=><Link key={key} aria-current={key===stage?"page":undefined}
              href={leadUrl(1,key)}>{label} ({leadData.counts[key]})</Link>)}
          </nav>
          <nav aria-label="עמודי פניות" className="row" style={{padding:16,flexWrap:"wrap"}}>
            {leadPage>1&&<Link href={leadUrl(leadPage-1)}>הקודם</Link>}
            <span>עמוד {leadPage} · {leadData.total} פניות בסינון הנוכחי</span>
            {leadPage*25<leadData.total&&<Link href={leadUrl(leadPage+1)}>הבא</Link>}
          </nav>
          {items.length === 0 ? <p className="muted" style={{ padding: 16 }}>{leadPage>1?"אין עוד פניות בעמוד זה.":"אין פניות בסינון זה."}</p> : (
            <table className="dtable"><caption className="sr-only">פניות</caption><thead><tr><th scope="col">שם</th><th scope="col">דרך חזרה</th><th scope="col">התקבלה</th><th scope="col">מצב</th><th scope="col"><span className="sr-only">פעולות</span></th></tr></thead>
              <tbody>{items.map((l) => <tr key={l.id}><td><b><bdi>{l.name}</bdi></b>{l.message && <span className="meta" style={{ display: "block" }}>{l.message}</span>}</td><td data-label="דרך חזרה"><LeadContact name={l.name} kind={l.contact_kind} contact={l.contact} /></td>
                <td data-label="התקבלה"><bdi className="num">{formatShortDate(l.created_at)} {formatTime(l.created_at)}</bdi></td><td data-label="מצב">{leadState[l.status] ?? l.status}{l.close_reason ? ` · ${closeReason[l.close_reason] ?? l.close_reason}` : ""}</td><td><LeadActions key={l.status_changed_at} id={l.id} changed={l.status_changed_at} status={l.status} /></td></tr>)}</tbody></table>
          )}
          </>}
        </section>
  );
}

async function Privacy({sp}:{sp:Query}) {
  const s=await requireCoach();
  if(!s.caps.owner) return <PolicyPreview/>;
  const storeDb=await requestDb(), today=localDate(new Date());
  const [piCtrlRes, piPrevRes, termsRes, privacyRes] = await Promise.all([
    storeDb.rpc("pi_controls_v1"),
    storeDb.rpc("pi_preview_v1", { p_window_start: new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1)).toISOString().slice(0, 10) }),
    storeDb.rpc("published_content_v1", { p_kind: "terms" }),
    storeDb.rpc("published_content_v1", { p_kind: "privacy_notice" }),
  ]);
  const termsVersion = (termsRes?.data as {version?: number} | null)?.version;
  const privacyVersion = (privacyRes?.data as {version?: number} | null)?.version;
  return (
      <>
        <PolicyPreview/>
        <PrivacyQueue current={sp.privacyQueue}/>
        <section className="panel stack" aria-labelledby="leg-t">
          <div className="panel-title"><h2 id="leg-t">מסמכים משפטיים, פרטיות והסכמות</h2></div>
          <div className="tiles">
            <div className="tile"><span>תנאי שימוש בתוקף</span><b>{termsVersion ? `גרסה ${termsVersion}` : "ברירת מחדל"}</b></div>
            <div className="tile"><span>מדיניות פרטיות בתוקף</span><b>{privacyVersion ? `גרסה ${privacyVersion}` : "ברירת מחדל"}</b></div>
          </div>
        </section>

        <section className="panel stack" aria-labelledby="pi-t">
          <div className="panel-title"><h2 id="pi-t">נתוני שימוש ודוחות מחקר</h2></div>
          <ProductIntelligencePanel
            controls={(piCtrlRes?.data ?? null) as Parameters<typeof ProductIntelligencePanel>[0]["controls"]}
            preview={(piPrevRes?.data ?? null) as Parameters<typeof ProductIntelligencePanel>[0]["preview"]}
            today={today}
          />
        </section>
      </>
  );
}
