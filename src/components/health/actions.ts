"use server";
import { revalidatePath } from "next/cache";
import { requireTrainee } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { toActionError, type ActionResult } from "@/lib/rpc";

/** Signs the active health declaration (R: answers are booleans for every question; full-name signature). Idempotent per request id. */
export async function submitHealth(contentVersionId: string, answers: Record<string, boolean>, signedName: string, requestId: string, limitations:string, details:string): Promise<ActionResult<{ clearanceRequired: boolean }>> {
  const s = await requireTrainee();
  if (!s.relationshipId) return { ok: false, code: "relationship_unavailable", message: "החשבון לא מחובר לאור." };
  if (!signedName.trim() || signedName.trim().length > 200) return { ok: false, code: "signature_required", message: "יש לחתום בשם המלא." };
  if(Object.values(answers).includes(true) && !details.trim()) return {ok:false,code:"details_required",message:"יש לפרט את התשובה החיובית."};
  try {
    const clearanceRequired=await asUser(async db=>{
      const {rows}=await db.query("select id,clearance_required from public.submit_health_v1($1,$2,$3,$4,$5)",
        [s.relationshipId,contentVersionId,signedName.trim(),JSON.stringify(answers),requestId]);
      await db.query("select or_private.declaration_notes($1,$2,$3)",
        [rows[0].id,limitations.trim()||null,details.trim()||null]);
      return Boolean(rows[0].clearance_required);
    });
    revalidatePath("/app"); revalidatePath("/app/account"); revalidatePath("/onboarding");
    return {ok:true,data:{clearanceRequired}};
  } catch(error) {
    if(error instanceof Error && error.message==="health_request_conflict")
      return {ok:false,code:"health_request_conflict",message:"כבר נשמרה הצהרה עם פרטים אחרים. יש לרענן את העמוד ולבדוק את ההצהרה לפני חתימה נוספת."};
    return toActionError(null);
  }
}
