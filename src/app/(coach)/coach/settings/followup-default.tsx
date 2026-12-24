import {revalidatePath} from "next/cache";
import {requireCoach} from "@/lib/session";
import {asUser} from "@/server/trainee";
import {followupDefault} from "@/server/followup";
import {addDaysIso,localDate} from "@/lib/dates";
import {followupEntry} from "@/lib/followup-entry";
import {toActionError} from "@/lib/rpc";
import {KeepForm,type FormAnswer} from "@/components/keep-form";

async function save(form:FormData):Promise<FormAnswer> {
  "use server";
  await requireCoach();
  const entry=followupEntry(form);
  if("field" in entry) return entry;
  try {
    await asUser(db=>db.query("select or_private.set_followup_rhythm($1,$2,$3,$4)",[entry.date,entry.hour,entry.cadence,entry.enabled]));
  } catch(error) {return {ok:false,text:toActionError(error as {code?:string;message?:string}).message};}
  revalidatePath("/coach","layout");
  return {ok:true,text:"התזמון נשמר."};
}

export async function FollowupDefault() {
  const current=await followupDefault();
  return <section className="panel stack" id="followup" aria-labelledby="fu-t">
    <div className="panel-title"><h2 id="fu-t">שאלוני מעקב לכולן</h2><span className="meta">{current?.enabled?"פעיל":"כבוי"}</span></div>
    <p>שאלון קבוע לכל מתאמנת עם מנוי פעיל. ב־PREMIUM נשלחים תמיד שאלון שבועי ושאלון חודשי. מי שמצטרפת בהמשך נכנסת לתזמון לבד. תזמון אישי בכרטיס של מתאמנת גובר עליו.</p>
    <KeepForm action={save} submit="שמירת תזמון לכולן">
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(min(100%,170px),1fr))",gap:12,alignItems:"end"}}>
        <label className="field">מועד ראשון<input className="input" name="date" type="date" required min="2000-01-01" max="2100-12-31" defaultValue={current?.anchor_date??addDaysIso(localDate(new Date()),1)}/></label>
        <label className="field">שעה בישראל<input className="input" name="hour" type="time" required defaultValue={current?.hour??"08:00"}/></label>
        <label className="field">תדירות<select className="select" name="cadence" defaultValue={current?.cadence??"monthly"}>
          <option value="monthly">פעם בחודש</option><option value="fortnightly">כל שבועיים</option>
        </select></label>
      </div>
      <p className="meta">השאלון החודשי כולל גם היקפים ותמונות. בשאלון של כל שבועיים הם לא מופיעים, והם ממשיכים לפי תדירות המדידות.</p>
      <label><input type="checkbox" name="enabled" defaultChecked={current?.enabled??true}/> שליחה אוטומטית</label>
    </KeepForm>
  </section>;
}
