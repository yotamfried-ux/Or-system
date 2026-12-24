"use server";
import { revalidatePath } from "next/cache";
import { requireTrainee } from "@/lib/session";
import { isUuid } from "@/lib/uuid";
import { asUser } from "@/server/trainee";
import { toActionError, type ActionResult } from "@/lib/rpc";

/** Signs the active health declaration (R: answers are booleans for every question; full-name signature). Idempotent per request id. */
export async function submitHealth(contentVersionId: string, answers: Record<string, boolean>, signedName: string, requestId: string, details:string): Promise<ActionResult<null>> {
  const s = await requireTrainee();
  if (!s.relationshipId) return { ok: false, code: "relationship_unavailable", message: "החשבון לא מחובר לאור." };
  if (!signedName.trim() || signedName.trim().length > 200) return { ok: false, code: "signature_required", message: "יש לחתום בשם המלא." };
  if(Object.values(answers).includes(true) && !details.trim()) return {ok:false,code:"details_required",message:"יש לפרט את התשובה החיובית."};
  try {
    await asUser(async db=>{
      const {rows}=await db.query("select id from public.submit_health_v1($1,$2,$3,$4,$5)",
        [s.relationshipId,contentVersionId,signedName.trim(),JSON.stringify(answers),requestId]);
      await db.query("select or_private.declaration_notes($1,$2,$3)",
        [rows[0].id,null,details.trim()||null]);
      // The form says that Or reads the answers, so signing it opens them to her.
      await db.query("select or_private.share_declaration($1)",[rows[0].id]);
    });
    revalidatePath("/app"); revalidatePath("/app/account"); revalidatePath("/onboarding");
    return {ok:true,data:null};
  } catch(error) {
    if(error instanceof Error && error.message==="health_request_conflict")
      return {ok:false,code:"health_request_conflict",message:"כבר נשמרה הצהרה עם פרטים אחרים. יש לרענן את העמוד ולבדוק את ההצהרה לפני חתימה נוספת."};
    return toActionError(null);
  }
}

/** Opens a declaration that was signed before the form said the coach reads it. */
export async function shareDeclaration(id: string): Promise<ActionResult<null>> {
  await requireTrainee();
  if (!/^[0-9a-f-]{36}$/.test(id)) return toActionError(null);
  try { await asUser((db) => db.query("select or_private.share_declaration($1)", [id])); }
  catch (error) { return toActionError(error as { message: string; code?: string }); }
  revalidatePath("/app/account");
  return { ok: true, data: null };
}

export async function removeCertificate(id: string): Promise<ActionResult<null>> {
  await requireTrainee();
  if (!isUuid(id)) return toActionError(null);
  try { await asUser((db) => db.query("select or_private.remove_certificate($1)", [id])); }
  catch (error) { return toActionError(error as { message: string; code?: string }); }
  revalidatePath("/app"); revalidatePath("/app/account"); revalidatePath("/onboarding");
  return { ok: true, data: null };
}
