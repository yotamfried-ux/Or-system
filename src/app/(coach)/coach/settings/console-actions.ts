"use server";
import {requireCoach} from "@/lib/session";
import {asUser} from "@/server/trainee";
import {revalidatePath} from "next/cache";

export type ConsoleResult={ok:boolean;text:string;field?:string};
const refused=(text:string,field?:string):ConsoleResult=>({ok:false,text,field});

export async function manageBusiness(_:ConsoleResult|null,form:FormData):Promise<ConsoleResult> {
  const s=await requireCoach();
  if(!s.caps.owner) return refused("נדרשת הרשאת בעלת העסק.");
  const field=(name:string)=>String(form.get(name)??"").trim();
  const action=field("action"),id=field("id"),reason=field("reason");
  try {
    await asUser(async db=>{
      if(!form.has("confirmed")) throw Error("confirmation_required");
      if(action==="privacy") await db.query("select public.decide_privacy_request_v1($1,$2,$3,$4)",[id,field("decision"),reason,form.has("hold")?true:null]);
      else if(action==="release") await db.query("select public.release_legal_hold_v1($1,$2)",[id,reason]);
      else throw Error("invalid_action");
    });
    revalidatePath("/coach/settings", "layout");
    return {ok:true,text:"הפעולה נרשמה."};
  } catch(e) {
    const err=e as {code?:string;message?:string};
    if(err.message==="step_up_required") return refused("יש לבצע אימות דו־שלבי עדכני.");
    if(err.code==="40001") return refused("הגרסה השתנתה. רעננו ובדקו את העדכון לפני שמירה.");
    if(err.code==="23505") return refused("הבקשה הזו כבר נרשמה עם פרטים אחרים.");
    return refused("לא התקבל אישור. בדקו הרשאות ושדות ורעננו לפני ניסיון נוסף.");
  }
}
