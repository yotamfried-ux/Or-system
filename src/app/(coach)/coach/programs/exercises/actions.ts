"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { toActionError, type ActionResult } from "@/lib/rpc";

export async function saveExercise(input: { id?: string; name: string; nameEn: string; category: string; equipment: string; instructions: string; keyPoints: string; commonMistakes: string; notes: string }): Promise<ActionResult<{ id: string }>> {
  if (!input.name.trim() || input.name.length > 160) return { ok: false, code: "invalid", message: "חסר שם לתרגיל." };
  if (input.nameEn.length > 160) return { ok: false, code: "invalid", message: "השם באנגלית ארוך מדי (עד 160 תווים)." };
  if (input.keyPoints.length > 2000 || input.commonMistakes.length > 2000) return { ok: false, code: "invalid", message: "דגשים וטעויות נפוצות — עד 2000 תווים כל אחד." };
  const id = input.id ?? randomUUID();
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("save_exercise_v2", { p_id: id, p_name: input.name.trim(), p_name_en: input.nameEn.trim(), p_category: input.category.trim(), p_equipment: input.equipment.split(",").map((x) => x.trim()).filter(Boolean), p_instructions: input.instructions.trim(), p_key_points: input.keyPoints.trim(), p_common_mistakes: input.commonMistakes.trim(), p_notes: input.notes.trim() });
  if (error) return toActionError(error);
  revalidatePath("/coach/programs/exercises");
  return { ok: true, data: { id } };
}

export async function archiveExercise(id: string, archived: boolean): Promise<ActionResult<null>> {
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("set_exercise_archived_v1", { p_id: id, p_archived: archived });
  if (error) return toActionError(error);
  revalidatePath("/coach/programs/exercises");
  return { ok: true, data: null };
}

/** Sets the exercise's demo video: withdraws the current approved one and adds + approves the coach's own link. Empty removes it. */
export async function setExerciseVideo(exerciseId: string, url: string): Promise<ActionResult<null>> {
  const u = url.trim();
  if (u && (u.length > 2048 || !/^https:\/\/[^\s/?#@:]+(\/\S*)?$/.test(u))) return { ok: false, code: "invalid", message: "קישור הסרטון צריך להתחיל ב־https:// (למשל קישור YouTube או Vimeo)." };
  const supabase = await supabaseServer();
  const { data: current, error: e1 } = await supabase.from("exercise_videos").select("id, url, reviewed_at, withdrawn_at").eq("exercise_id", exerciseId);
  if (e1) return toActionError(e1);
  const live = (current ?? []).filter((v) => v.reviewed_at && !v.withdrawn_at);
  if (u && live.some((v) => v.url === u)) return { ok: true, data: null };
  for (const v of live) { const { error } = await supabase.rpc("approve_exercise_video_v1", { p_id: v.id, p_approved: false }); if (error) return toActionError(error); }
  if (u) {
    const id = randomUUID();
    const { error: e2 } = await supabase.rpc("add_exercise_video_v1", { p_exercise_id: exerciseId, p_id: id, p_url: u, p_origin: "coach", p_persona: "" });
    if (e2) return toActionError(e2);
    const { error: e3 } = await supabase.rpc("approve_exercise_video_v1", { p_id: id, p_approved: true });
    if (e3) return toActionError(e3);
  }
  revalidatePath("/coach/programs/exercises");
  return { ok: true, data: null };
}
