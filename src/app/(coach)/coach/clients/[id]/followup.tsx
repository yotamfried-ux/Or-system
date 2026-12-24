import {KeepForm} from "@/components/keep-form";
import {saveFollowup} from "./actions";
import {asUser} from "@/server/trainee";
import {localDate} from "@/lib/dates";
import {followupDefault} from "@/server/followup";

export async function Followup({id,premium}:{id:string;premium:boolean}) {
  const current=await asUser(async db=>(await db.query<{
    anchor_date:string;hour:string;enabled:boolean;cadence:string;
  }>(`select anchor_date::text,to_char(local_time,'HH24:MI') as hour,enabled,cadence
      from public.checkin_schedules where relationship_id=$1`,[id])).rows[0]);
  const general=current?undefined:await followupDefault();
  const chosen=current?.cadence??(premium?"weekly":general?.cadence??"monthly");
  // Weekly belongs to PREMIUM. Without it the monthly questionnaire is what she really gets.
  const cadence=chosen==="weekly"&&!premium?"monthly":chosen;
  return <details className="panel"><summary>תזמון שאלוני מעקב · {current?(current.enabled?"פעיל":"כבוי"):general?.enabled?"לפי הקבוע לכולן":"לא הוגדר"}</summary>
    {general?.enabled&&<p className="meta">השאלונים נשלחים לפי התזמון הקבוע לכולן. שמירה כאן תקבע תזמון אישי במקומו.</p>}
    <KeepForm action={saveFollowup.bind(null,id)} submit="שמירת תזמון">
      <label>מועד ראשון<input className="input" name="date" type="date" required min="2000-01-01" max="2100-12-31" defaultValue={current?.anchor_date??general?.anchor_date??localDate(new Date())}/></label>
      <label>שעה בישראל<input className="input" name="hour" type="time" required defaultValue={current?.hour??general?.hour??"08:00"}/></label>
      <label className="field">תדירות<select className="select" name="cadence" defaultValue={cadence}>
        <option value="monthly">פעם בחודש</option>
        <option value="fortnightly">כל שבועיים</option>
        {premium&&<option value="weekly">כל שבוע, וגם פעם בחודש · PREMIUM</option>}
      </select></label>
      <p className="meta">השאלון החודשי כולל גם היקפים ותמונות. בשאלון של כל שבועיים הם לא מופיעים, והם ממשיכים לפי תדירות המדידות.</p>
      <label><input type="checkbox" name="enabled" defaultChecked={current?.enabled??true}/> שליחת השאלונים</label>
    </KeepForm></details>;
}
