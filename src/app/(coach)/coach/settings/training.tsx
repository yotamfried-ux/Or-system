import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireCoach } from "@/lib/session";
import { defaults } from "@/server/training";
import { asUser } from "@/server/trainee";

const fields = [
  ["rep_min","מינימום חזרות",1,1000],["rep_max","מקסימום חזרות",1,1000],
  ["rest","מנוחה בתרגיל מורכב (שניות)",0,3600],["accessory","מנוחה בתרגיל עזר (שניות)",0,3600],
  ["sets","מספר סטים",1,50],["rir","RIR התחלתי (רשות)",0,20],["weeks","שבועות עד להמלצת Deload (רשות)",1,104]
] as const;

async function save(form:FormData) {
  "use server";
  await requireCoach();
  const values=fields.map(([key])=>form.get(key)||null);
  const invalid=fields.some(([key,,min,max],i)=>{
    const n=Number(values[i]);
    return values[i]===null ? key!=="weeks" && key!=="rir" : !Number.isInteger(n)||n<min||n>max;
  });
  if(invalid||Number(values[0])>Number(values[1])) redirect("/coach/settings?defaults=invalid#training");
  await asUser(db=>db.query(`select or_private.save_training_defaults($1,$2,$3,$4,$5,$6,$7)`, values));
  revalidatePath("/coach/programs","layout");
  redirect("/coach/settings?defaults=saved#training");
}

export async function Training({status}:{status?:string}) {
  const data=await defaults();
  return <section className="panel stack" id="training"><h2>אימוני כוח · ברירות מחדל</h2>
    <p>השינויים יחולו רק על תרגילים שיתווספו מעכשיו. בכל סט אפשר לערוך את היעד ואת הערת הטווח.</p>
    <form className="stack" action={save}><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(min(100%,170px),1fr))",gap:12,alignItems:"end"}}>
      {fields.map(([key,label,min,max])=><label key={key} className="field">{label}
        <input className="input" type="number" name={key} min={min} max={max} required={key!=="weeks"&&key!=="rir"} defaultValue={data[key]??""}/>
      </label>)}</div><button className="btn btn--primary" style={{justifySelf:"start"}}>שמירת ברירות מחדל</button>
      {status==="saved" && <p role="status">ההגדרות נשמרו.</p>}
      {status==="invalid" && <p role="alert">בדקי את הטווחים. מספר החזרות המינימלי צריך להיות קטן מהמקסימום או שווה לו.</p>}
    </form></section>;
}
