import { FreshCode } from "@/components/coach/fresh-code";
import Link from "next/link";
import {asUser} from "@/server/trainee";
import {ConsoleForm} from "./console-form";

type Request={id:string;kind:string;name:string;state:string;details:string;reason:string;created:string;hold:boolean};
type Page<T>={rows:T[];total:number};
const stateNames:Record<string,string>={submitted:"התקבלה",in_review:"בטיפול",approved:"אושרה",rejected:"נדחתה",fulfilled:"הושלמה"};
const reason=<label>נימוק<textarea className="input" name="reason" minLength={3} maxLength={1000} required/></label>;

function pager(page:number,total:number,key:string) {
  const href=(n:number)=>"/coach/settings/privacy?"+key+"="+n+"#"+key;
  return <nav className="row" aria-label="פניות פרטיות">
    {page>1&&<Link href={href(page-1)}>הקודם</Link>}
    <span>עמוד {page} · {total} רשומות</span>
    {page*10<total&&<Link href={href(page+1)}>הבא</Link>}
  </nav>;
}
const pageOf=(s?:string)=>Math.min(1000000,Math.max(1,Math.floor(Number(s)||1)));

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
        <label>החלטה<select name="decision" className="select" required defaultValue="">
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
