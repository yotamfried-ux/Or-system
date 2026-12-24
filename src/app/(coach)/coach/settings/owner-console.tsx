import { FreshCode } from "@/components/coach/fresh-code";
import Link from "next/link";
import {asUser} from "@/server/trainee";
import {MeasurementConfig} from "@/components/measurement-config";
import {ConsoleForm} from "./console-form";

type Plan={id:string;plan_id:string;code:string;title:string;tier:string;version:number;revision:number;
  state:string;price_minor:number;currency:string;contract_months:number;session_count:number|null;renewal:string;
  freeze_allowed:boolean;response_cadence:string|null;available:boolean;effective_from:string;effective_until:string|null;
  change_reason:string|null;entitlements:Record<string,unknown>};
type Request={id:string;kind:string;name:string;state:string;details:string;reason:string;created:string;hold:boolean};
type Page<T>={rows:T[];total:number};
const stateNames:Record<string,string>={published:"פורסם",draft:"טיוטה",retired:"סיום תוקף",submitted:"התקבלה",in_review:"בטיפול",approved:"אושרה",rejected:"נדחתה",fulfilled:"הושלמה"};
const reason=<label>נימוק<textarea className="input" name="reason" minLength={3} maxLength={1000} required/></label>;

function Draft({v,today}:{v?:Plan;today:string}) {
  const editing=v?.state==="draft";
  return <details>
    <summary>{!v?"יצירת מסלול":editing?"עריכת טיוטה":"שכפול לגרסה חדשה"}</summary>
    <ConsoleForm action="draft" id={editing?v.id:crypto.randomUUID()} label="שמירת טיוטת מסלול">
      <input name="plan" type="hidden" value={v?.plan_id??crypto.randomUUID()}/>
      {editing&&<input name="revision" type="hidden" value={v.revision}/>}
      {!v&&<>
        <label>שם מסלול<input required className="input" name="title" maxLength={120}/></label>
        <label>קוד מסלול באנגלית<input required className="input" dir="ltr" name="code" pattern="[a-z][a-z0-9_\-]{1,63}"/></label>
        <label>רמה<select className="input" name="tier"><option value="basic">Basic</option><option value="premium">Premium</option><option value="personal">אישי</option><option value="group">קבוצתי</option></select></label>
      </>}
      <label>מחיר<input required className="input" name="price" type="number" min={0} max={1000000} step=".01" defaultValue={v?v.price_minor/100:""}/></label>
      <label>קוד מטבע<input required dir="ltr" className="input" name="currency" pattern="[A-Za-z]{3}" defaultValue={v?.currency??"ILS"}/></label>
      <label>חודשי התחייבות<select className="input" name="months" defaultValue={v?.contract_months}><option>3</option><option>6</option></select></label>
      <label>מפגשים באישי או בקבוצתי<input className="input" name="sessions" type="number" min="1" max="1000" defaultValue={v?.session_count??""}/></label>
      <label>חידוש<select className="input" name="renewal" defaultValue={v?.renewal}><option value="none">ללא</option><option value="monthly">חודשי</option></select></label>
      <label>תדירות מענה<input className="input" name="response" maxLength={500} defaultValue={v?.response_cadence??""}/></label>
      <label>זכויות המסלול (JSON)<textarea className="input" dir="ltr" required name="entitlements" defaultValue={JSON.stringify(v?.entitlements??{})}/></label>
      <label>בתוקף מיום<input required className="input" name="start" type="date" min={today} defaultValue={editing?v.effective_from:today}/></label>
      <label>סיום תוקף בלעדי<input className="input" name="end" type="date" defaultValue={editing?v.effective_until??"":""}/></label>
      <label><input type="checkbox" name="freeze" defaultChecked={v?.freeze_allowed}/> אפשרות הקפאה</label>
      <label><input type="checkbox" name="available" defaultChecked={v?.available??true}/> זמין להצטרפות אחרי פרסום</label>
    </ConsoleForm>
  </details>;
}
function pager(page:number,total:number,key:string) {
  const href=(n:number)=>"/coach/settings/"+(key==="catalog"?"prices":"privacy")+"?"+key+"="+n+"#"+key;
  return <nav className="row" aria-label={key==="catalog"?"גרסאות מסלולים":"פניות פרטיות"}>
    {page>1&&<Link href={href(page-1)}>הקודם</Link>}
    <span>עמוד {page} · {total} רשומות</span>
    {page*10<total&&<Link href={href(page+1)}>הבא</Link>}
  </nav>;
}
const pageOf=(s?:string)=>Math.min(1000000,Math.max(1,Math.floor(Number(s)||1)));

export async function Catalog({today,current}:{today:string;current?:string}) {
  const page=pageOf(current);
  const data=await asUser(async db=>(await db.query<{v:Page<Plan>}>("select or_private.catalog_page($1) v",[(page-1)*10])).rows[0].v).catch(()=>null);
  return <section id="catalog" className="panel stack">
    <h2>קטלוג מסלולים וגרסאות</h2>
    <p>שינוי מסלול שפורסם נעשה באמצעות טיוטה חדשה. לשחזור תנאים קודמים שכפלו את הגרסה הרצויה. חוזים חתומים נשארים ללא שינוי.</p>
    <Draft today={today}/>
    {!data?<p role="alert">טעינת הקטלוג נכשלה.</p>:<>
      {data.rows.map(v=><details key={v.id+"."+v.revision}>
        <summary>{v.title} · גרסה {v.version} · {stateNames[v.state]}</summary>
        <p>{v.code} · {v.tier} · {(v.price_minor/100).toFixed(2)} {v.currency} · {v.contract_months} חודשים · {v.session_count??"ללא הגבלת"} מפגשים</p>
        <p>{v.effective_from} עד {v.effective_until??"ללא מועד סיום"} · {v.available?"זמין":"לא זמין"} · {v.freeze_allowed?"כולל הקפאה":"ללא הקפאה"} · חידוש {v.renewal==="monthly"?"חודשי":"ללא"}</p>
        <p>מענה {v.response_cadence??"לא נקבע"} · זכויות <bdi>{JSON.stringify(v.entitlements)}</bdi></p>
        {v.change_reason&&<p>נימוק לפרסום · {v.change_reason}</p>}
        <Draft v={v} today={today}/>
        {v.state==="draft"&&<ConsoleForm action="publish" id={v.id} label="פרסום הגרסה השמורה">
          <input name="revision" type="hidden" value={v.revision}/>{reason}
        </ConsoleForm>}
        {v.state==="published"&&<ConsoleForm action="retire" id={v.id} label="סיום הצעת הגרסה">
          <label>סיום תוקף בלעדי<input className="input" name="end" min={today} type="date" required/></label>
        </ConsoleForm>}
      </details>)}
      {pager(page,data.total,"catalog")}
      {Array.from(new Map(data.rows.map(v=>[v.plan_id,v])).values()).map(v=>
        <details key={v.plan_id}><summary>תדירות מדידות · {v.title}</summary><MeasurementConfig plan={v.plan_id}/></details>)}
    </>}
  </section>;
}

export async function PrivacyQueue({current}:{current?:string}) {
  const page=pageOf(current);
  const data=await asUser(async db=>(await db.query<{v:Page<Request>}>("select or_private.privacy_page($1) v",[(page-1)*10])).rows[0].v)
    .catch((err:{message?:string})=>err.message==="step_up_required"?"mfa" as const:null);
  if(data==="mfa") return <section id="privacyQueue" className="panel stack"><h2>פניות פרטיות וזכויות</h2><FreshCode why="לפני צפייה בפניות פרטיות צריך קוד מהאפליקציה."/></section>;
  if(!data) return <p role="alert">לא ניתן לטעון את בקשות הפרטיות.</p>;
  return <section id="privacyQueue" className="panel stack">
    <h2>פניות פרטיות וזכויות</h2>
    {data.rows.map(r=><details key={r.id+"."+r.state}>
      <summary>{r.name} · {r.kind} · {stateNames[r.state]} · {r.created.slice(0,10)}</summary>
      <p>{r.details}</p><p>{r.reason}</p>
      {["submitted","in_review","approved"].includes(r.state)&&<ConsoleForm action="privacy" id={r.id} label="רישום החלטה">
        <label>החלטה<select name="decision" className="input" required defaultValue="">
          <option value="">בחירה</option>
          {r.state==="submitted"&&<option value="in_review">העברה לבדיקה</option>}
          {r.state==="approved"?<option value="fulfilled">הטיפול הושלם בפועל</option>:<>
            <option value="approved">אישור</option><option value="rejected">דחייה</option></>}
        </select></label>
        {!r.hold&&<label><input type="checkbox" name="hold"/> השהיית מחיקה מטעמים משפטיים</label>}
        {reason}
      </ConsoleForm>}
      {r.hold&&<ConsoleForm action="release" id={r.id} label="שחרור השהיה משפטית">{reason}</ConsoleForm>}
    </details>)}
    {pager(page,data.total,"privacyQueue")}
  </section>;
}
