"use server";
import { revalidatePath } from "next/cache";
import { requireTrainee } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { toActionError, type ActionResult } from "@/lib/rpc";
import { cleanPhone, validPhone } from "@/lib/phone";

const msgs: Record<string, string> = {
  onboarding_fields_required: "חסרים שדות חובה בפרטים.", invalid_onboarding_input: "אחד הפרטים לא תקין. כדאי לבדוק את תאריך הלידה ואת המסלול.", stale_onboarding_revision: "הטופס עודכן ממקום אחר. רענני את העמוד.",
  onboarding_consents_required: "כדי לסיים צריך לחתום על הצהרת הבריאות ולאשר את התקנון.",
};

type Saved = { ok: true; data: { revision: number } } | { ok: false; code: string; message: string; field?: string };
const birthDate = new Set(["minor_policy_not_approved", "below_minimum_age"]);

/** The first entry the database would refuse, named by its field so that the form can lead to it. */
function invalidField(patch: Record<string, unknown>): { field: string; message: string } | null {
  const text = (k: string) => typeof patch[k] === "string" ? patch[k] as string : null;
  const email = text("email"), phone = text("phone");
  if ((text("full_name") ?? "").length > 200) return { field: "full_name", message: "השם ארוך מדי" };
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return { field: "email", message: "כתובת האימייל לא נראית תקינה" };
  if (phone && !validPhone(phone)) return { field: "phone", message: "מספר הטלפון לא תקין, למשל 050-1234567" };
  if ((text("city") ?? "").length > 200) return { field: "city", message: "שם העיר ארוך מדי" };
  if ((text("preferred_address") ?? "").length > 200) return { field: "preferred_address", message: "הטקסט ארוך מדי" };
  return null;
}

export async function saveOnboarding(revision: number, input: Record<string, unknown>, complete: boolean): Promise<Saved> {
  const s = await requireTrainee();
  if (!s.relationshipId) return { ok: false, code: "relationship_unavailable", message: "החשבון לא מחובר לאור." };
  const patch = typeof input.phone === "string" ? { ...input, phone: cleanPhone(input.phone) || null } : input;
  const invalid = invalidField(patch);
  if (invalid) return { ok: false, code: "invalid_field", ...invalid };
  const storeDb = await requestDb();
  const { data, error } = await storeDb.rpc("save_onboarding_v1", { p_relationship_id: s.relationshipId, p_expected_revision: revision, p_patch: patch as never, p_complete: complete });
  if (error) return msgs[error.message] ? { ok: false, code: error.message, message: msgs[error.message] }
    : { ...toActionError(error), ...(birthDate.has(error.message) && { field: "birth_date" }) };
  if (complete) revalidatePath("/app");
  else revalidatePath("/onboarding"); // the terms can be read only once their plan is saved
  return { ok: true, data: { revision: Number((data as { revision?: number } | null)?.revision ?? revision + 1) } };
}

export async function acceptTerms(contentVersionId: string, signedName: string): Promise<ActionResult<null>> {
  const s = await requireTrainee();
  if (!s.relationshipId) return { ok: false, code: "relationship_unavailable", message: "החשבון לא מחובר לאור." };
  if (!signedName.trim()) return { ok: false, code: "signature_required", message: "יש לחתום בשם המלא." };
  const storeDb = await requestDb();
  const { error } = await storeDb.rpc("accept_terms_v1", { p_relationship_id: s.relationshipId, p_content_version_id: contentVersionId, p_signed_name: signedName.trim() });
  if (error) return toActionError(error);
  return { ok: true, data: null };
}
