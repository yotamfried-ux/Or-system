"use server";
import { requestDb } from "@/lib/db/server";
import { toActionError, type ActionResult } from "@/lib/rpc";

export async function startWorkout(calendarWorkoutId: string): Promise<ActionResult<{ sessionId: string }>> {
  const storeDb = await requestDb();
  const { data, error } = await storeDb.rpc("open_workout_v1", { p_calendar_workout_id: calendarWorkoutId });
  if (error || !data) return toActionError(error);
  return { ok: true, data: { sessionId: (data as unknown as { id: string }).id } };
}
