"use server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { toActionError, type ActionResult } from "@/lib/rpc";

export type CheckinAnswers = { outlook?:string; preparation?:string; protein_goal?:string; measurements?:Record<string,number|null>; weight_kg: number; average_steps: number | null; protein_grams: number | null; energy: number; sleep: number; load: number; recovery: number; hunger: number; fullness: number; habits: number; pain: boolean; pain_notes: string | null; worked: string; challenge: string };
const scales = ["energy", "sleep", "load", "recovery", "hunger", "fullness", "habits"] as const;

/** U07: submits the check-in. Mirrors submit_checkin_v1 validation; the server stays authoritative (idempotent on identical answers). */
export async function submitCheckin(checkinId: string, a: CheckinAnswers): Promise<ActionResult<null>> {
  const bad = !(a.weight_kg > 0) || (a.average_steps !== null && a.average_steps < 0) || (a.protein_grams !== null && a.protein_grams < 0)
    || scales.some((k) => ![1, 2, 3, 4, 5].includes(a[k])) || !a.worked.trim() || !a.challenge.trim() || a.worked.length > 2000 || a.challenge.length > 2000
    || (!a.pain && a.pain_notes?.trim()) || (a.pain_notes?.length ?? 0) > 2000;
  if (bad) return { ok: false, code: "invalid_checkin_answers", message: "יש שדה חסר או לא תקין. בדקו את השדות המסומנים." };
  const answers: Record<string, unknown> = { ...a, worked: a.worked.trim(), challenge: a.challenge.trim(), pain_notes: a.pain ? (a.pain_notes?.trim() || null) : null };
  if (a.average_steps === null) delete answers.average_steps;
  if (a.protein_grams === null) delete answers.protein_grams;
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("submit_checkin_v1", { p_checkin_id: checkinId, p_answers: answers as never });
  if (error) {
    if (error.message === "protein_required") return { ok: false, code: "protein_required", message: "במסלול שלך נדרש לציין כמות חלבון ממוצעת." };
    if (error.message === "checkin_already_submitted") return { ok: false, code: "checkin_already_submitted", message: "השאלון הזה כבר נשלח." };
    return toActionError(error);
  }
  revalidatePath("/app"); revalidatePath(`/app/checkin/${checkinId}`);
  return { ok: true, data: null };
}
