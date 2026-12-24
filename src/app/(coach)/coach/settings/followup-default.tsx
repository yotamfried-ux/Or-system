import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {requireCoach} from "@/lib/session";
import {asUser} from "@/server/trainee";
import {followupDefault} from "@/server/followup";
import {addDaysIso,localDate} from "@/lib/dates";

async function save(form:FormData) {
  "use server";
  await requireCoach();
  const day=String(form.get("date")??""),hour=String(form.get("hour")??"");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!/^\d{2}:\d{2}$/.test(hour)) redirect("/coach/settings?followup=invalid#followup");
  await asUser(db=>db.query("select or_private.set_followup_default($1,$2,$3)",[day,hour,form.has("enabled")]));
  revalidatePath("/coach","layout");
  redirect("/coach/settings?followup=saved#followup");
}

export async function FollowupDefault({status}:{status?:string}) {
  const current=await followupDefault();
  return <section className="panel stack" id="followup" aria-labelledby="fu-t">
    <div className="panel-title"><h2 id="fu-t">שאלוני מעקב לכולן</h2><span className="meta">{current?.enabled?"פעיל":"כבוי"}</span></div>
    <p>שאלון חודשי לכל מתאמנת עם מנוי פעיל, וב־PREMIUM גם שאלון שבועי. מי שמצטרפת בהמשך נכנסת לתזמון לבד. תזמון אישי בכרטיס של מתאמנת גובר עליו.</p>
    <form className="stack" action={save}>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(min(100%,170px),1fr))",gap:12,alignItems:"end"}}>
        <label className="field">מועד ראשון<input className="input" name="date" type="date" required defaultValue={current?.anchor_date??addDaysIso(localDate(new Date()),1)}/></label>
        <label className="field">שעה בישראל<input className="input" name="hour" type="time" required defaultValue={current?.hour??"08:00"}/></label>
      </div>
      <label><input type="checkbox" name="enabled" defaultChecked={current?.enabled??true}/> שליחה אוטומטית</label>
      <button className="btn btn--primary" style={{justifySelf:"start"}}>שמירת תזמון לכולן</button>
      {status==="saved"&&<p role="status">התזמון נשמר.</p>}
      {status==="invalid"&&<p role="alert">צריך לבחור תאריך ושעה.</p>}
    </form>
  </section>;
}
