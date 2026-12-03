"use server";
import { revalidatePath } from "next/cache";
import { requireTrainee } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { toActionError, type ActionResult } from "@/lib/rpc";

/** Signs the active health declaration (R: answers are booleans for every question; full-name signature). Idempotent per request id. */
export async function submitHealth(contentVersionId: string, answers: Record<string, boolean>, signedName: string, requestId: string): Promise<ActionResult<{ clearanceRequired: boolean }>> {
  const s = await requireTrainee();
  if (!s.relationshipId) return { ok: false, code: "relationship_unavailable", message: "החשבון לא מחובר לאור." };
  if (!signedName.trim() || signedName.trim().length > 200) return { ok: false, code: "signature_required", message: "יש לחתום בשם המלא." };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("submit_health_v1", { p_relationship_id: s.relationshipId, p_content_version_id: contentVersionId, p_answers: answers, p_signed_name: signedName.trim(), p_request_id: requestId });
  if (error) return error.message === "invalid_health_answers" ? { ok: false, code: error.message, message: "יש לענות על כל השאלות." } : toActionError(error);
  revalidatePath("/app"); revalidatePath("/app/account"); revalidatePath("/onboarding");
  return { ok: true, data: { clearanceRequired: Boolean((data as { clearance_required?: boolean } | null)?.clearance_required) } };
}
