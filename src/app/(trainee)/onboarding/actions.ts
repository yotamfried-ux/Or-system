"use server";
import { revalidatePath } from "next/cache";
import { requireTrainee } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { toActionError, type ActionResult } from "@/lib/rpc";

const msgs: Record<string, string> = {
  onboarding_fields_required: "חסרים שדות חובה בפרטים.", invalid_onboarding_input: "יש שדה לא תקין (למשל אימייל, טלפון או גיל).", stale_onboarding_revision: "הטופס עודכן ממקום אחר. רענני את העמוד.",
  onboarding_consents_required: "כדי לסיים צריך לחתום על הצהרת הבריאות ולאשר את התקנון.",
};

export async function saveOnboarding(revision: number, patch: Record<string, unknown>, complete: boolean): Promise<ActionResult<{ revision: number }>> {
  const s = await requireTrainee();
  if (!s.relationshipId) return { ok: false, code: "relationship_unavailable", message: "החשבון לא מחובר לאור." };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("save_onboarding_v1", { p_relationship_id: s.relationshipId, p_expected_revision: revision, p_patch: patch as never, p_complete: complete });
  if (error) return msgs[error.message] ? { ok: false, code: error.message, message: msgs[error.message] } : toActionError(error);
  if (complete) revalidatePath("/app");
  return { ok: true, data: { revision: Number((data as { revision?: number } | null)?.revision ?? revision + 1) } };
}

export async function acceptTerms(contentVersionId: string, signedName: string): Promise<ActionResult<null>> {
  const s = await requireTrainee();
  if (!s.relationshipId) return { ok: false, code: "relationship_unavailable", message: "החשבון לא מחובר לאור." };
  if (!signedName.trim()) return { ok: false, code: "signature_required", message: "יש לחתום בשם המלא." };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("accept_terms_v1", { p_relationship_id: s.relationshipId, p_content_version_id: contentVersionId, p_signed_name: signedName.trim() });
  if (error) return toActionError(error);
  return { ok: true, data: null };
}
