import {randomUUID} from "node:crypto";
import Link from "next/link";
import {redirect} from "next/navigation";
import {requireCoach} from "@/lib/session";
import {requestDb} from "@/lib/db/server";
import {asUser} from "@/server/trainee";
import {KeepForm,type FormAnswer} from "@/components/keep-form";
import {localDate,localMidnightUtc} from "@/lib/dates";
import {days,fields,modes,BookingFieldError,readBooking,type BookingSettings} from "@/lib/booking-settings";

type Version={id:string;version:number;state:string;revision:number;settings:BookingSettings;effective_from:string|null;change_reason?:string};
export type BookingSnapshot={current:Version|null;versions:Version[];history:Version[];total:number};
type Impact={future_reservations_created_before:number;active_memberships:number};
const refused="הפעולה לא הושלמה. בדקי את הערכים ואת הגרסה העדכנית לפני ניסיון נוסף.";
const changed="המדיניות או המספרים השתנו מאז שהעמוד נפתח. מה שהוקלד נשאר כאן. רענני לפני ניסיון נוסף.";

async function submit(operation:"save"|"publish"|"restore",page:number,form:FormData):Promise<FormAnswer> {
  "use server";
  if(!(await requireCoach()).caps.owner) return {ok:false,text:"נדרשת הרשאת בעלת העסק."};
  try {
    await asUser(async db=>{
      await db.query("select pg_advisory_xact_lock(hashtextextended('setting:booking',0))");
      const snapshot=(await db.query<{v:BookingSnapshot}>(
        "select or_private.setting_page('booking',$1) v",[(page-1)*10])).rows[0].v;
      const draft=snapshot.versions[0];
      if((snapshot.current?.id??"")!==form.get("current") || (draft?.id??"")!==form.get("id") ||
          String(draft?.revision??"")!==form.get("revision")) throw Error("stale_revision");
      if(operation==="publish") {
        const reason=String(form.get("reason")??"").trim();
        const day=String(form.get("date")??"");
        if(!draft||!form.has("confirm")) throw Error("invalid_request");
        if(!/^\d{4}-\d\d-\d\d$/.test(day)||localDate(localMidnightUtc(day))!==day||day<localDate(new Date()))
          throw new BookingFieldError("invalid_date","date","התאריך צריך להיות היום או אחריו");
        if(reason.length<3||reason.length>1000) throw new BookingFieldError("invalid_reason","reason","צריך לכתוב סיבה, לפחות 3 תווים");
        const preview=(await db.query<{v:Impact}>("select public.preview_business_setting_v1($1) v",[draft.id])).rows[0].v;
        if(String(preview.active_memberships)!==form.get("members") ||
          String(preview.future_reservations_created_before)!==form.get("reservations")) throw Error("stale_preview");
        await db.query(`select public.publish_business_setting_v1($1,$2,
          case when $3::date=(now() at time zone 'Asia/Jerusalem')::date then now()
               else $3::date::timestamp at time zone 'Asia/Jerusalem' end,$4)`,[draft.id,draft.revision,day,reason]);
        return;
      }
      const prior=snapshot.history.find(v=>v.id===form.get("source")&&v.state==="published");
      if(operation==="restore"&&(draft||!prior)) throw Error("draft_conflict");
      const settings=operation==="restore"?prior!.settings:readBooking(form,draft?.settings??snapshot.current?.settings??{});
      await db.query("select public.save_business_setting_draft_v1($1,'booking',$2,$3)",
        [draft?.id??randomUUID(),draft?.revision??null,settings]);
    });
  } catch(error) {
    if(error instanceof BookingFieldError) return {ok:false,text:error.text,field:error.field};
    const {message,code}=error as {message?:string;code?:string};
    if(code!=="40001"&&!message?.startsWith("stale_")&&!message?.includes("draft_conflict")) return {ok:false,text:refused};
    // Publishing starts from what is stored, so the newer draft can be shown at once. An edit would overwrite it.
    return operation==="publish"?{ok:false,refresh:true,text:"הטיוטה או המספרים השתנו בינתיים. העמוד מציג עכשיו את הגרסה העדכנית. בדקי אותה ואשרי שוב."}:{ok:false,text:changed};
  }
  return redirect(`/coach/settings/booking?booking=${operation==="publish"?"published":"saved"}#bk-t`);
}

function Summary({settings}:{settings:BookingSettings}) {
  return <div className="stack">
    {Object.entries(modes).map(([mode,title])=>{
      const row=settings.modes?.[mode];
      if(!row) return null;
      const rules=(Object.keys(fields) as (keyof typeof fields)[])
        .filter(k=>row[k]!==undefined).map(k=>fields[k][0]+" · "+row[k]);
      return <div key={mode}><b>{title}</b>
        {rules.map(rule=><p key={rule}>{rule}</p>)}
        {row.availability ? days.map((day,i)=><p key={day}>{day} · <bdi>{row.availability?.[i]?.map(r=>r.join("–")).join(", ")||"סגור"}</bdi></p>)
          : <p>אין הגבלת שעות</p>}
      </div>;
    })}
    <p>תאריכים חסומים · <bdi>{settings.exception_dates?.join(", ")||"אין"}</bdi></p>
    <p>{settings.approval_required?"שינוי עצמי של מועד חסום":"אין דרישת אישור לשינוי מועד"}</p>
    {settings.no_show&&<p>סף אי־הגעה שנשמר · {settings.no_show.auto_restrict_after}. אין הגבלה אוטומטית.</p>}
  </div>;
}

export async function BookingEditor({snapshot,status,page}:{snapshot:BookingSnapshot;status?:string;page:number}) {
  const draft=snapshot.versions[0];
  const values=draft?.settings??snapshot.current?.settings;
  const preview=draft?await (await requestDb()).rpc("preview_business_setting_v1",{p_version_id:draft.id}):null;
  const impact=preview?.data as Impact|null;
  const today=localDate(new Date());
  const identity=<>
    <input type="hidden" name="current" value={snapshot.current?.id??""}/>
    <input type="hidden" name="id" value={draft?.id??""}/>
    <input type="hidden" name="revision" value={draft?.revision??""}/>
  </>;
  return <>
    {status==="saved"&&<p role="status">הטיוטה נשמרה לבדיקה.</p>}
    {status==="published"&&<p role="status">הגרסה פורסמה למועד שנבחר.</p>}
    <details key={draft?.id+"."+draft?.revision}>
      <summary>עריכת טיוטת מדיניות הזמנות {draft&&"· גרסה "+draft.version}</summary>
      <p>שמירת טיוטה אינה משנה הזמנות קיימות. שדה מספרי ריק משאיר את הכלל ללא הגבלה.</p>
      <KeepForm action={submit.bind(null,"save",page)} submit="שמירת טיוטה לבדיקה">
        {identity}
        {Object.entries(modes).map(([mode,title])=>{
          const row=values?.modes?.[mode];
          return <fieldset className="stack" key={mode} style={{minWidth:0}}>
            <legend>{title}</legend>
            {(Object.keys(fields) as (keyof typeof fields)[]).map(key=>{
              if(key==="capacity"&&mode!=="group") return null;
              const [label,min,max]=fields[key];
              return <label className="field" key={key}>{label}
                <input className="input" type="number" min={min} max={max} name={mode+"."+key} defaultValue={row?.[key]}/>
              </label>;
            })}
            <label className="field">שעות זמינות לשינוי מועד
              <select className="select" name={mode+".schedule"} defaultValue={row?.availability?"limited":"any"}>
                <option value="any">ללא הגבלת שעות</option><option value="limited">לפי החלונות השבועיים</option>
              </select>
            </label>
            <details open={!!row?.availability}>
              <summary>חלונות שבועיים לפי שעון ישראל</summary>
              <p>במצב חלונות שבועיים יום ריק סגור. אפשר להזין עד שישה טווחים מופרדים בפסיק, למשל <bdi dir="ltr">08:00-12:00, 16:00-19:00</bdi>.</p>
              {days.map((day,i)=><label className="field" key={day}>{day}
                <input className="input" dir="ltr" name={mode+".day"+i} maxLength={100} defaultValue={row?.availability?.[i]?.map(pair=>pair.join("-")).join(", ")}/>
              </label>)}
            </details>
          </fieldset>;
        })}
        <label className="field">תאריכים חסומים בפורמט YYYY-MM-DD, תאריך בכל שורה
          <textarea className="textarea" name="dates" dir="ltr" maxLength={4500} defaultValue={values?.exception_dates?.join("\n")}/>
        </label>
        <label><input name="approval" type="checkbox" defaultChecked={values?.approval_required}/> חסימת שינוי עצמי של מועד עד לתיאום עם המאמנת</label>
      </KeepForm>
    </details>
    {draft&&<details open={status==="saved"}>
      <summary>בדיקת טיוטה לפני פרסום · גרסה {draft.version}</summary>
      <Summary settings={draft.settings}/>
      {!impact ? <p role="alert">לא ניתן לפרסם עד לטעינת השפעת השינוי.</p> : <>
        <p>נכון לעכשיו יש {impact.active_memberships} מנויים פעילים ו־{impact.future_reservations_created_before} אימונים עתידיים ששומרים על התנאים הקיימים.</p>
        <KeepForm action={submit.bind(null,"publish",page)} submit="פרסום מדיניות ההזמנות">
          {identity}
          <input type="hidden" name="members" value={impact.active_memberships}/>
          <input type="hidden" name="reservations" value={impact.future_reservations_created_before}/>
          <label>תחילת תוקף לפי שעון ישראל, היום לפרסום מיידי<input className="input" name="date" type="date" min={today} required/></label>
          <label>סיבת השינוי<textarea className="input" name="reason" required minLength={3} maxLength={1000}/></label>
          {/* A changed draft has to be confirmed again. */}
          <label key={[draft.revision,impact.active_memberships,impact.future_reservations_created_before].join()}><input type="checkbox" required name="confirm"/> בדקתי את הגרסה השמורה ואישרתי את תנאיה להזמנות חדשות.</label>
        </KeepForm>
      </>}
    </details>}
    <details open={page>1}>
      <summary>היסטוריית מדיניות ההזמנות</summary>
      {snapshot.history.map(v=><details key={v.id}>
        <summary>גרסה {v.version} · {v.effective_from?"בתוקף מ־"+localDate(v.effective_from):"טיוטה"}</summary>
        {v.change_reason&&<p>{v.change_reason}</p>}
        <Summary settings={v.settings}/>
        {v.state==="published"&&!draft&&<KeepForm action={submit.bind(null,"restore",page)} submit="שחזור כטיוטה חדשה" className="btn btn--quiet">
          {identity}<input type="hidden" name="source" value={v.id}/>
        </KeepForm>}
      </details>)}
      {(page>1||snapshot.total>10)&&<nav aria-label="גרסאות מדיניות" className="row">
        {page>1&&<Link href={`/coach/settings/booking?history=${page-1}#bk-t`}>הקודם</Link>}
        <span>עמוד {page}</span>
        {page*10<snapshot.total&&<Link href={`/coach/settings/booking?history=${page+1}#bk-t`}>הבא</Link>}
      </nav>}
    </details>
  </>;
}
