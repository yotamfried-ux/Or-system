import {randomUUID} from "node:crypto";
import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {requireCoach} from "@/lib/session";
import {requestDb} from "@/lib/db/server";

const fields=[
 ["hero","eyebrow","כותרת מקדימה",60],["hero","title","כותרת ראשית",90],["hero","subtitle","כותרת משנה",320],["hero","cta_label","כפתור פנייה",40],
 ["about","title","כותרת ההיכרות",90],["about","body","היכרות",2400],["about","approach","הגישה שלי",1200],
 ["contact","phone","טלפון",40],["contact","email","אימייל",254],["contact","instagram","שם באינסטגרם",30],["contact","area","אזור",80],["contact","hours","שעות פעילות",120],
 ["seo","title","כותרת בחיפוש",70],["seo","description","תיאור בחיפוש",170],
] as const;
const positions=["תמונה ראשית","היכרות","היכרות נוספת","אונליין","אישי","משותף"];
type Photo={slot:string;object:string;alt:string};
type Content=Partial<Record<typeof fields[number][0],Record<string,string>>>&{
 photos?:Photo[]; services?:{kind:string;title:string;body?:string;visible?:boolean}[];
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
 if(form.get("publish")==="yes") {
   const result=await db.rpc("publish_landing_v1",{p_expected_revision:revision,p_request_id:randomUUID()});
   if(result.error) return back("invalid");
   revalidatePath("/");
   return back("published");
 }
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
const statusCopy:Record<string,string>={invalid:"פרטי הטיוטה אינם תקינים. בדקי כותרת, פרטי קשר ותמונות.",saved:"הטיוטה נשמרה. לפרסום יש לאשר בנפרד.",published:"הגרסה פורסמה.",stale:"הטיוטה השתנתה. יש לרענן לפני העריכה.",denied:"נדרשת הרשאת בעלת העסק."};
export function LandingEditor({snapshot,status}:{snapshot:Snapshot;status?:string}) {
 const {draft:{content,revision},state}=snapshot;
 const photos=content.photos??[];
 const ordered=[photos.find(p=>p.slot==="hero"),photos.find(p=>p.slot==="about"),...photos.filter(p=>p.slot==="gallery")];
 return <>
   <p>{state.live_version?"גרסה מפורסמת "+state.live_version:"טרם פורסם"} · טיוטה {revision}</p>
   {status&&<p role="status">{statusCopy[status]}</p>}
   <details><summary>עריכת דף הנחיתה</summary>
   <form action={edit} className="stack" key={revision}>
    <input type="hidden" name="revision" value={revision}/>
    {fields.map(([part,key,title,max])=><label key={part+key} className="field">{title}
      <textarea className="textarea" name={part+"."+key} rows={max>300?5:1} maxLength={max} defaultValue={content[part]?.[key]??""}/>
    </label>)}
    {content.services?.map(s=><fieldset key={s.kind} className="stack"><legend>{s.title}</legend>
      <label>שם השירות<input className="input" name={s.kind+".title"} defaultValue={s.title} required/></label>
      <label>תיאור<textarea className="textarea" name={s.kind+".body"} defaultValue={s.body}/></label>
      <label><input type="checkbox" name={s.kind+".visible"} defaultChecked={s.visible!==false}/> הצגה באתר</label>
    </fieldset>)}
    <p>לאחר העלאת תמונות מאושרות הזיני את מזהי הנכסים ואת הטקסט החלופי. את ארבעת המקומות בגלריה ממלאים לפי הסדר.</p>
    {positions.map((label,i)=><fieldset key={label}><legend>{label}</legend>
      <label>מזהה נכס<input dir="ltr" className="input" name={"object"+i} defaultValue={ordered[i]?.object}/></label>
      <label>תיאור נגיש<input className="input" name={"alt"+i} maxLength={160} defaultValue={ordered[i]?.alt}/></label>
    </fieldset>)}
    <button className="btn btn--primary">שמירת טיוטה</button>
   </form></details>
   {!state.draft_matches_live&&<form action={edit} className="stack">
     <input type="hidden" name="revision" value={revision}/>
     <label><input type="checkbox" required/> אישור פרסום טיוטה שמורה {revision} וכל התמונות שבה באתר</label>
     <button name="publish" value="yes" className="btn btn--primary">פרסום הגרסה השמורה</button>
   </form>}
 </>;
}
