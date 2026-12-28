import { notFound, redirect } from "next/navigation";
import {PrivacyQueue} from "../owner-console";
import {PricesSection} from "../prices";
import { UndoProvider } from "@/components/ui/undo-bar";
import { ClosedSection } from "../closed";
import { HoursSection } from "../hours";
import { MovesSection } from "../moves";
import { Training } from "../training";
import { RemindersSection } from "../reminders";
import { TrackingSection } from "../tracking";
import Link from "next/link";
import { PageTitle } from "@/components/ui/page-title";
import { LeadContact } from "../lead-contact";
import { requireCoach } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { formatShortDate, formatTime, localDate } from "@/lib/dates";
import { LeadActions } from "../forms";
import { ProductIntelligencePanel } from "../owner-hub";
import { renamed, sections, type Section } from "../sections";

type Query = {privacyQueue?:string;leads?:string;stage?:string};
type Props = {params:Promise<{section:string}>;searchParams:Promise<Query>};
const closeReason: Record<string, string> = { joined: "הצטרפה", not_relevant: "לא רלוונטי", no_response: "אין מענה", duplicate: "פנייה כפולה", other: "אחר" };
const leadState: Record<string, string> = { new: "חדשה", contacted: "חזרתי אליה", closed: "נסגרה" };
const known = (key:string): Section|undefined => sections.find(x=>x.key===key);

export async function generateMetadata({params}:Props) { return {title:known((await params).section)?.title??"הגדרות"}; }

export default async function SettingsSection({params,searchParams}:Props) {
  const s = await requireCoach();
  const key=(await params).section;
  if(Object.hasOwn(renamed,key)) redirect(("/coach/settings/"+renamed[key]).replace(/\/$/,""));
  const section=known(key);
  if(!section || (section.owner && !s.caps.owner)) notFound();
  const sp=await searchParams;
  return (
    <div className="stack" style={{ gap: 20, maxWidth: ["hours","moves","closed"].includes(section.key) ? 720 : 980, marginInline: "auto", width: "100%" }}>
      <header className="page-head"><div><PageTitle parent="/coach/settings">{section.title}</PageTitle></div></header>
      {section.key==="reminders" && <RemindersSection/>}
      {section.key==="tracking" && <TrackingSection/>}
      {section.key==="training" && <Training/>}
      {section.key==="hours" && <UndoProvider><HoursSection/></UndoProvider>}
      {section.key==="moves" && <UndoProvider><MovesSection/></UndoProvider>}
      {section.key==="closed" && <UndoProvider><ClosedSection/></UndoProvider>}
      {section.key==="prices" && <PricesSection/>}
      {section.key==="leads" && <Leads sp={sp}/>}
      {section.key==="privacy" && <Privacy sp={sp}/>}
    </div>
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
  const db=await requestDb(), today=localDate(new Date());
  const [controls, preview] = await Promise.all([
    db.rpc("pi_controls_v1"),
    db.rpc("pi_preview_v1", { p_window_start: new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1)).toISOString().slice(0, 10) }),
  ]);
  return (
      <>
        <PrivacyQueue current={sp.privacyQueue}/>
        <details className="panel fold" id="pi-t"><summary>נתוני שימוש ודוחות מחקר</summary>
          <ProductIntelligencePanel
            controls={(controls?.data ?? null) as Parameters<typeof ProductIntelligencePanel>[0]["controls"]}
            preview={(preview?.data ?? null) as Parameters<typeof ProductIntelligencePanel>[0]["preview"]}
            today={today}
          />
        </details>
      </>
  );
}
