import {revalidatePath} from "next/cache";
import {requireCoach} from "@/lib/session";
import {asUser} from "@/server/trainee";
import {localDate} from "@/lib/dates";
import {followupDefault} from "@/server/followup";

export async function Followup({id,premium}:{id:string;premium:boolean}) {
  const current=await asUser(async db=>(await db.query<{
    anchor_date:string;hour:string;enabled:boolean;cadence:string;
  }>(`select anchor_date::text,to_char(local_time,'HH24:MI') as hour,enabled,cadence
      from public.checkin_schedules where relationship_id=$1`,[id])).rows[0]);
  const general=current?undefined:await followupDefault();
  async function save(form:FormData) {
    "use server";
    await requireCoach();
    await asUser(db=>db.query("select or_private.set_followup($1,$2,$3,$4,$5)",
      [id,form.get("date"),form.get("hour"),form.has("weekly"),form.has("enabled")]));
    revalidatePath("/coach","layout");
  }
  return <details className="panel"><summary>תזמון שאלוני מעקב · {current?(current.enabled?"פעיל":"כבוי"):general?.enabled?"לפי הקבוע לכולן":"לא הוגדר"}</summary>
    {general?.enabled&&<p className="meta">השאלונים נשלחים לפי התזמון הקבוע לכולן. שמירה כאן תקבע תזמון אישי במקומו.</p>}
    <form action={save} className="stack">
      <label>מועד ראשון<input className="input" name="date" type="date" required defaultValue={current?.anchor_date??general?.anchor_date??localDate(new Date())}/></label>
      <label>שעה בישראל<input className="input" name="hour" type="time" required defaultValue={current?.hour??general?.hour??"08:00"}/></label>
      <label><input type="checkbox" name="enabled" defaultChecked={current?.enabled??true}/> הפעלת שאלון חודשי</label>
      {premium&&<label><input type="checkbox" name="weekly" defaultChecked={current?current.cadence==="weekly":true}/> גם שאלון שבועי · PREMIUM</label>}
      <button className="btn btn--primary">שמירת תזמון</button>
    </form></details>;
}
