import {randomUUID} from "node:crypto";
import {redirect} from "next/navigation";
import {requireCoach} from "@/lib/session";
import {requestDb} from "@/lib/db/server";

const modes={personal:"אישי",group:"קבוצתי",online:"אונליין"};
const fields={
  min_lead_minutes:["זמן מינימלי להזמנה בדקות",0,43200],
  reschedule_notice_minutes:["התראה לשינוי בדקות",0,43200],
  cancel_notice_minutes:["התראה לביטול בדקות",0,43200],
  horizon_days:["טווח הזמנה בימים",1,730],
  capacity:["מספר משתתפים מרבי",1,40]
} as const;
type Settings={modes?:Record<string,Record<string,number>>;exception_dates?:string[]};
type Version={id:string;version:number;state:string;revision:number;settings:Settings;effective_from:string};
export type BookingSnapshot={current:Version|null;versions:Version[]};
function back(state:string):never {redirect("/coach/settings?booking="+state+"#bk-t");}

async function save(form:FormData) {
  "use server";
  if(!(await requireCoach()).caps.owner) return back("failed");
  const db=await requestDb();
  const values:Record<string,Record<string,number>>={};
  for(const mode of Object.keys(modes)) {
    const row:Record<string,number>={};
    for(const [key,[,min,max]] of Object.entries(fields)) {
      const value=String(form.get(mode+"."+key)??"").trim();
      if(!value || (key==="capacity"&&mode!=="group")) continue;
      if(!/^\d+$/.test(value)||Number(value)<min||Number(value)>max) return back("failed");
      row[key]=Number(value);
    }
    values[mode]=row;
  }
  const dates=String(form.get("dates")??"").split(/[,\s]+/).filter(Boolean);
  const id=String(form.get("id")??"");
  const result=await db.rpc("save_business_setting_draft_v1",{
    p_version_id:id||randomUUID(),p_category:"booking",
    p_expected_revision:id?Number(form.get("revision")):null as never,
    p_settings:{modes:values,exception_dates:[...new Set(dates)]}
  });
  return back(result.error?"failed":"saved");
}
export async function BookingEditor({snapshot,status}:{snapshot:BookingSnapshot;status?:string}) {
  const draft=snapshot.versions.find(v=>v.state==="draft");
  const values=draft?.settings??snapshot.current?.settings;
  const preview=draft?await (await requestDb()).rpc("preview_business_setting_v1",{p_version_id:draft.id}):null;
  const impact=preview?.data as {future_reservations_created_before:number;active_memberships:number}|null;
  return <details open={!!status}>
    <summary>עריכת טיוטת מדיניות הזמנות {draft&&"· גרסה "+draft.version}</summary>
    <p>השמירה מיועדת לבדיקה בלבד. היא לא משנה הזמנות, הסכמים או את מדיניות הביטול בתוקף. שדה ריק משאיר את הכלל ללא הגדרה.</p>
    {status==="failed"&&<p role="alert">לא ניתן לשמור. בדקי את הערכים ורענני אם הטיוטה השתנתה.</p>}
    {status==="saved"&&<p role="status">הטיוטה נשמרה לבדיקה.</p>}
    {impact&&<p>מנויים פעילים · {impact.active_memberships} | הזמנות קיימות שישמרו את תנאיהן · {impact.future_reservations_created_before}</p>}
    <form action={save} className="stack">
      <input type="hidden" name="id" value={draft?.id??""}/>
      <input type="hidden" name="revision" value={draft?.revision??""}/>
      {Object.entries(modes).map(([mode,title])=><fieldset className="stack" key={mode} style={{minWidth:0}}>
        <legend>{title}</legend>
        {Object.entries(fields).map(([key,[label,min,max]])=>key==="capacity"&&mode!=="group"?null:
          <label className="field" key={key}>{label}
            <input className="input" type="number" min={min} max={max} name={mode+"."+key} defaultValue={values?.modes?.[mode]?.[key]}/>
          </label>)}
      </fieldset>)}
      <label className="field">תאריכים חסומים בפורמט YYYY-MM-DD, תאריך בכל שורה
        <textarea className="textarea" name="dates" dir="ltr" maxLength={4500} defaultValue={values?.exception_dates?.join("\n")}/>
      </label>
      <button className="btn btn--primary">שמירת טיוטה לבדיקה</button>
    </form>
  </details>;
}
