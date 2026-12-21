import Link from "next/link";
import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {requireCoach} from "@/lib/session";
import {requestDb} from "@/lib/db/server";

const fields=[
 ["hero","eyebrow","כותרת מקדימה",60],["hero","title","כותרת ראשית",90],["hero","subtitle","כותרת משנה",320],["hero","cta_label","כפתור פנייה",40],
 ["about","title","כותרת ההיכרות",90],["about","body","היכרות",2400],["about","approach","הגישה שלי",1200],
 ["contact","phone","טלפון",20],["contact","email","אימייל",254],["contact","instagram","שם באינסטגרם",30],["contact","area","אזור",80],["contact","hours","שעות פעילות",120],
 ["seo","title","כותרת בחיפוש",70],["seo","description","תיאור בחיפוש",170],
] as const;
const positions=["תמונה ראשית","היכרות","גלריה 1","גלריה 2","גלריה 3","גלריה 4"];
const sections={about:"היכרות",services:"שירותים",plans:"מסלולים מהקטלוג",gallery:"גלריה"};
type ListedPlan={code:string;show_price:boolean;note:string};
type Photo={slot:string;object:string;alt:string};
type Content=Partial<Record<typeof fields[number][0],Record<string,string>>>&{
 sections?:string[]; plans?:ListedPlan[]; photos?:Photo[]; services?:{kind:string;title:string;body?:string;visible?:boolean}[];
};
export type Snapshot={draft:{revision:number;content:Content};state:{live_version:number|null;revision:number;draft_matches_live:boolean}};
const back=(state:string)=>redirect("/coach/settings?website="+state+"#lp-t");

async function edit(form:FormData) {
 "use server";
 if(!(await requireCoach()).caps.owner) return back("denied");
 const db=await requestDb();
 const revision=Number(form.get("revision"));
 const {data}=await db.rpc("landing_admin_v1");
 const current=data as unknown as Snapshot|null;
 if(!current||current.draft.revision!==revision) return back("stale");
 const content=current.draft.content;
 const text=(name:string)=>String(form.get(name)??"").trim();
 for(const [section,key] of fields) {
   const part=content[section]??{};
   const value=text(section+"."+key);
   if(value) part[key]=value; else delete part[key];
   content[section]=part;
 }
 for(const service of content.services??[]) {
   service.title=text(service.kind+".title");
   service.body=text(service.kind+".body");
   service.visible=form.has(service.kind+".visible");
 }
 const order=Object.keys(sections).map(key=>({key,rank:Number(text("order."+key))})).filter(x=>x.rank!==0);
 if(order.some(x=>!Number.isInteger(x.rank)||x.rank<1||x.rank>4)||new Set(order.map(x=>x.rank)).size!==order.length) return back("order");
 content.sections=order.sort((a,b)=>a.rank-b.rank).map(x=>x.key);
 if(form.has("contact.visible")) content.sections.push("contact");
 const plans:ListedPlan[]=[];
 for(let i=0;i<8;i++) {
   const code=text("plan"+i),note=text("note"+i),show_price=form.has("price"+i);
   if(!code&&!note&&!show_price) continue;
   if(!code||plans.some(x=>x.code===code)) return back("invalid");
   plans.push({code,note,show_price});
 }
 content.plans=plans;
 const photos:Photo[]=[];
 let gap=false;
 for(const i of positions.keys()) {
   const object=text("object"+i),alt=text("alt"+i);
   if(!object) {if(i>=2) gap=true;continue;}
   if(!alt||gap) return back("invalid");
   photos.push({object,alt,slot:i===0?"hero":i===1?"about":"gallery"});
 }
 content.photos=photos;
 const result=await db.rpc("save_landing_draft_v1",{p_expected_revision:revision,p_content:content as never});
 if(result.error) return back(result.error.code==="40001"?"stale":"invalid");
 revalidatePath("/coach/settings");
 return back("saved");
}
const statusCopy:Record<string,string>={invalid:"פרטי הטיוטה אינם תקינים. בדקי כותרת, פרטי קשר ותמונות.",saved:"הטיוטה נשמרה. לפרסום יש לאשר בנפרד.",order:"לכל חלק גלוי יש לבחור מספר שונה בסדר התצוגה.",stale:"הטיוטה השתנתה. יש לרענן לפני העריכה.",denied:"נדרשת הרשאת בעלת העסק."};
export function LandingEditor({snapshot,status}:{snapshot:Snapshot;status?:string}) {
 const {draft:{content,revision},state}=snapshot;
 const parts=content.sections??[...Object.keys(sections),"contact"];
 const photos=content.photos??[];
 const ordered=[photos.find(p=>p.slot==="hero"),photos.find(p=>p.slot==="about"),...photos.filter(p=>p.slot==="gallery")];
 return <>
   <p>{state.live_version?"גרסה מפורסמת "+state.live_version:"הדף לא מפורסם"} · טיוטה {revision}</p>
   {status&&Object.hasOwn(statusCopy,status)&&<p role="status">{statusCopy[status]}</p>}
   <details><summary>עריכת דף הנחיתה</summary>
   <form action={edit} className="stack" key={revision}>
    <input type="hidden" name="revision" value={revision}/>
    {fields.map(([part,key,title,max])=><label key={part+key} className="field">{title}
      <textarea className="textarea" name={part+"."+key} required={part==="hero"&&key==="title"} rows={max>300?5:1} maxLength={max} defaultValue={content[part]?.[key]??""}/>
    </label>)}
    {content.services?.map(s=><fieldset key={s.kind} className="stack"><legend>{s.title}</legend>
      <label>שם השירות<input className="input" maxLength={60} name={s.kind+".title"} defaultValue={s.title} required/></label>
      <label>תיאור<textarea className="textarea" maxLength={500} name={s.kind+".body"} defaultValue={s.body}/></label>
      <label><input type="checkbox" name={s.kind+".visible"} defaultChecked={s.visible!==false}/> הצגה באתר</label>
    </fieldset>)}
    <fieldset className="stack"><legend>סדר התצוגה אחרי הטעויות הנפוצות</legend>
      <p>בחרי מספר שונה לכל חלק גלוי. חלק מוסתר יישאר בעורך בלבד.</p>
      {Object.entries(sections).map(([key,title])=><label key={key}>{title}
        <select className="select" name={"order."+key} defaultValue={parts.filter(k=>k!=="contact").indexOf(key)+1}>
          <option value="0">מוסתר</option>{[1,2,3,4].map(n=><option key={n} value={n}>{n}</option>)}
        </select>
      </label>)}
      <label><input name="contact.visible" type="checkbox" defaultChecked={parts.includes("contact")}/> הצגת אזור הסיום ופרטי הקשר</label>
    </fieldset>
    <details><summary>מסלולים ומחירים מהקטלוג</summary>
      <p>הזיני קודים מהקטלוג לפי סדר ההצגה. רק גרסאות פעילות יופיעו בסקירה. להצגה יש לבחור מיקום למסלולים בסדר התצוגה.</p>
      {Array.from({length:8},(_,i)=><fieldset className="stack" key={i}><legend>מסלול {i+1}</legend>
        <label>קוד מסלול<input dir="ltr" className="input" name={"plan"+i} maxLength={64} defaultValue={content.plans?.[i]?.code}/></label>
        <label>הערה לציבור<input className="input" name={"note"+i} maxLength={200} defaultValue={content.plans?.[i]?.note}/></label>
        <label><input type="checkbox" name={"price"+i} defaultChecked={content.plans?.[i]?.show_price}/> אישור הצגת המחיר</label>
      </fieldset>)}
    </details>
    <p>לאחר העלאת תמונות מאושרות הזיני את מזהי הנכסים ואת הטקסט החלופי. את ארבעת המקומות בגלריה ממלאים לפי הסדר.</p>
    {positions.map((label,i)=><fieldset key={label}><legend>{label}</legend>
      <label>מזהה נכס<input dir="ltr" className="input" name={"object"+i} defaultValue={ordered[i]?.object}/></label>
      <label>תיאור נגיש<input className="input" name={"alt"+i} maxLength={160} defaultValue={ordered[i]?.alt}/></label>
    </fieldset>)}
    <button className="btn btn--primary">שמירת טיוטה</button>
   </form></details>
   <Link className="btn btn--quiet" href="/coach/settings/website">סקירה, פרסום והיסטוריית גרסאות</Link>
 </>;
}
