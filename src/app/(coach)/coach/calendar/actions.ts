"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { toActionError, type ActionResult } from "@/lib/rpc";
import { localDateTimeUtc, TZ } from "@/lib/dates";

const okDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d), okTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

/** T29: schedule one workout of an active assignment at a local date/time. */
export async function scheduleWorkout(input: { assignmentId: string; workoutKey: string; date: string; time: string }): Promise<ActionResult<{ id: string }>> {
  if (!okDate(input.date) || !okTime(input.time) || !input.workoutKey) return { ok: false, code: "invalid", message: "יש לבחור מתאמנת, אימון, תאריך ושעה." };
  const supabase = await supabaseServer();
  const id = randomUUID();
  const { error } = await supabase.rpc("schedule_workout_v1", { p_id: id, p_assignment_id: input.assignmentId, p_workout_key: input.workoutKey, p_scheduled_at: localDateTimeUtc(input.date, input.time).toISOString(), p_time_zone: TZ });
  if (error) return toActionError(error);
  revalidatePath("/coach/calendar"); revalidatePath("/coach");
  return { ok: true, data: { id } };
}

export async function moveWorkout(id: string, revision: number, date: string, time: string): Promise<ActionResult<null>> {
  if (!okDate(date) || !okTime(time)) return { ok: false, code: "invalid", message: "תאריך או שעה לא תקינים." };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("move_workout_v1", { p_id: id, p_expected_revision: revision, p_scheduled_at: localDateTimeUtc(date, time).toISOString() });
  if (error) return toActionError(error);
  revalidatePath("/coach/calendar");
  return { ok: true, data: null };
}

export async function cancelWorkout(id: string, revision: number): Promise<ActionResult<null>> {
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("cancel_workout_v1", { p_id: id, p_expected_revision: revision });
  if (error) return toActionError(error);
  revalidatePath("/coach/calendar");
  return { ok: true, data: null };
}
