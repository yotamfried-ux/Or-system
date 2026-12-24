"use server";
import {requireCoach} from "@/lib/session";
import {asUser} from "@/server/trainee";
import {revalidatePath} from "next/cache";

export type ConsoleResult={ok:boolean;text:string};
const refused=(text:string):ConsoleResult=>({ok:false,text});

export async function manageBusiness(_:ConsoleResult|null,form:FormData):Promise<ConsoleResult> {
  const s=await requireCoach();
  if(!s.caps.owner) return refused("נדרשת הרשאת בעלת העסק.");
  const field=(name:string)=>String(form.get(name)??"").trim();
  const action=field("action"),id=field("id"),reason=field("reason"),revision=field("revision")||null;
  try {
    await asUser(async db=>{
      if(action==="draft"){
        const plan=field("plan");
        if(form.has("code")) await db.query("select public.create_plan_v1($1,$2,$3,$4)",[plan,field("code"),field("tier"),field("title")]);
        const price=field("price");
        if(!/^\d{1,7}(\.\d{1,2})?$/.test(price)) throw Error("invalid_price");
        const draft={
          price_minor:Math.round(Number(price)*100),currency:field("currency").toUpperCase(),
          contract_months:Number(field("months")),session_count:field("sessions")?Number(field("sessions")):null,
          renewal:field("renewal"),freeze_allowed:form.has("freeze"),response_cadence:field("response")||null,
          available:form.has("available"),effective_from:field("start"),effective_until:field("end")||null,
          entitlements:JSON.parse(field("entitlements")),
        };
        await db.query("select public.save_plan_draft_v1($1,$2,$3,$4)",[id,plan,revision,draft]);
        return;
      }
      if(!form.has("confirmed")) throw Error("confirmation_required");
      if(action==="publish") await db.query("select public.publish_plan_version_v1($1,$2,$3)",[id,revision,reason]);
      else if(action==="retire") await db.query("select public.retire_plan_version_v1($1,$2)",[id,field("end")]);
      else if(action==="privacy") await db.query("select public.decide_privacy_request_v1($1,$2,$3,$4)",[id,field("decision"),reason,form.has("hold")?true:null]);
      else if(action==="release") await db.query("select public.release_legal_hold_v1($1,$2)",[id,reason]);
      else throw Error("invalid_action");
    });
    revalidatePath("/coach/settings");
    return {ok:true,text:action==="draft"?"הטיוטה נשמרה. בדקו את הגרסה השמורה לפני פרסום.":"הפעולה נרשמה."};
  } catch(e) {
    const err=e as {code?:string;message?:string};
    if(err.message==="step_up_required") return refused("יש לבצע אימות דו־שלבי עדכני.");
    if(err.code==="40001") return refused("הגרסה השתנתה. רעננו ובדקו את העדכון לפני שמירה.");
    if(err.code==="23505") return refused("קוד המסלול או מזהה הבקשה כבר בשימוש.");
    if(err.message==="sessions_not_applicable") return refused("מספר מפגשים מתאים למסלול אישי או קבוצתי בלבד.");
    if(e instanceof SyntaxError) return refused("יש להזין את הזכויות כאובייקט JSON תקין.");
    return refused("לא התקבל אישור. בדקו הרשאות, שדות ותאריכי תוקף ורעננו לפני ניסיון נוסף.");
  }
}
