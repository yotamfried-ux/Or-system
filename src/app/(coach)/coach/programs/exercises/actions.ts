"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { toActionError, type ActionResult } from "@/lib/rpc";

export async function saveExercise(input: { id?: string; name: string; category: string; equipment: string; instructions: string; notes: string }): Promise<ActionResult<{ id: string }>> {
  if (!input.name.trim() || input.name.length > 160) return { ok: false, code: "invalid", message: "חסר שם לתרגיל." };
  const id = input.id ?? randomUUID();
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("save_exercise_v1", { p_id: id, p_name: input.name.trim(), p_category: input.category.trim(), p_equipment: input.equipment.split(",").map((x) => x.trim()).filter(Boolean), p_instructions: input.instructions.trim(), p_notes: input.notes.trim() });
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
