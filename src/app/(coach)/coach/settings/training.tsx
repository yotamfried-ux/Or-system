import { revalidatePath } from "next/cache";
import { requireCoach } from "@/lib/session";
import { defaults } from "@/server/training";
import { defaultsLine } from "@/lib/programs/training";
import { asUser } from "@/server/trainee";
import { KeepForm, type FormAnswer } from "@/components/keep-form";
import { toActionError } from "@/lib/rpc";

const fields = [
  ["rep_min","מינימום חזרות",1,1000],["rep_max","מקסימום חזרות",1,1000],
  ["rest","מנוחה בתרגיל מורכב (שניות)",0,3600],["accessory","מנוחה בתרגיל עזר (שניות)",0,3600],
  ["sets","מספר סטים",1,50],["rir","חזרות ברזרבה, RIR (לא חובה)",0,20],["weeks","אחרי כמה שבועות לשקול תוכנית חדשה או שבוע הקלה (לא חובה)",1,104]
] as const;

async function save(form:FormData):Promise<FormAnswer> {
  "use server";
  await requireCoach();
  const values=fields.map(([key])=>form.get(key)||null);
  for(const [i,[key,,min,max]] of fields.entries()) {
    const n=Number(values[i]);
    if(values[i]===null ? key!=="weeks"&&key!=="rir" : !Number.isInteger(n)||n<min||n>max) return {ok:false,field:key,text:`מספר שלם בין ${min} ל־${max}`};
  }
  if(Number(values[0])>Number(values[1])) return {ok:false,field:"rep_max",text:"המקסימום צריך להיות גדול מהמינימום או שווה לו"};
  try {await asUser(db=>db.query(`select or_private.save_training_defaults($1,$2,$3,$4,$5,$6,$7)`, values));}
  catch(error) {return {ok:false,text:toActionError(error as {code?:string;message?:string}).message};}
  revalidatePath("/coach/programs","layout");
  return {ok:true,text:"ההגדרות נשמרו."};
}

/** What holds now, in words, for the settings list. */
export const trainingNow = async () => defaultsLine(await defaults());

export async function Training() {
  const data=await defaults();
  return <section className="panel stack" id="training"><h2>אימוני כוח · ברירות מחדל</h2>
    <p>כל תרגיל שנוסף לתוכנית נכנס עם המספרים האלה, ואפשר לשנות אותם במקום. תוכניות קיימות לא משתנות.</p>
    <KeepForm action={save} submit="שמירת ברירות מחדל"><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(min(100%,170px),1fr))",gap:12,alignItems:"end"}}>
      {fields.map(([key,label,min,max])=><label key={key} className="field">{label}
        <input className="input" type="number" name={key} min={min} max={max} required={key!=="weeks"&&key!=="rir"} defaultValue={data[key]??""}/>
      </label>)}</div>
    </KeepForm></section>;
}
