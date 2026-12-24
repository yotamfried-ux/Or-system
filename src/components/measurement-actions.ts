"use server";
import {revalidatePath} from "next/cache";
import {requireCoach} from "@/lib/session";
import {asUser} from "@/server/trainee";
import type {Cadence} from "./measurement-editor";

export async function saveCadence(plan:string|null,rel:string|null,prev:Cadence,form:FormData) {
  await requireCoach();
  const revision=form.get("revision");
  if(typeof revision!=="string" || !/^(0|[1-9]\d*)$/.test(revision)) {
    return {...prev,error:true,message:"גרסת התדירות חסרה או שגויה. יש לרענן את העמוד."};
  }
  try {
    const {rows}=await asUser(db=>db.query<{v:Cadence}>(
      "select or_private.cadence_version($1,$2,$3,$4,$5) v",
      [plan,rel,revision,form.get("weight")||null,form.get("circ")||null]));
    if(rel) revalidatePath("/coach/clients/"+rel); else revalidatePath("/coach/settings","layout");
    return {...rows[0].v,error:false,message:"תדירות המדידות נשמרה."};
  } catch(e) {
    return {...prev,error:true,message:(e as {code?:string}).code==="40001"
      ?"התדירות השתנתה בינתיים. רעננו ובדקו את הגרסה האחרונה."
      :"לא התקבל אישור לשמירה. בדקו שהערכים בין 1 ל־365 ורעננו לפני ניסיון נוסף."};
  }
}
