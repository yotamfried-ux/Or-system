"use server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { toActionError, type ActionResult } from "@/lib/rpc";
import { localDateTimeUtc } from "@/lib/dates";

/** U10: the trainee moves her own planned individual workout; booking policy windows are enforced by the server. */
export async function traineeMove(id: string, revision: number, date: string, time: string): Promise<ActionResult<null>> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { ok: false, code: "invalid", message: "תאריך או שעה לא תקינים." };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("move_workout_v1", { p_id: id, p_expected_revision: revision, p_scheduled_at: localDateTimeUtc(date, time).toISOString() });
  if (error) return toActionError(error);
  revalidatePath("/app/calendar"); revalidatePath("/app");
  return { ok: true, data: null };
}

export async function traineeCancel(id: string, revision: number): Promise<ActionResult<null>> {
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("trainee_cancel_workout_v1", { p_id: id, p_expected_revision: revision });
  if (error) return toActionError(error);
  revalidatePath("/app/calendar"); revalidatePath("/app");
  return { ok: true, data: null };
}
