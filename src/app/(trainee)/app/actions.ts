"use server";
import { revalidatePath } from "next/cache";
import { requestDb } from "@/lib/db/server";
import { toActionError, type ActionResult } from "@/lib/rpc";
import { addDaysIso, localDate } from "@/lib/dates";
import { asUser } from "@/server/trainee";
import { isUuid } from "@/lib/uuid";

export async function startWorkout(calendarWorkoutId: string): Promise<ActionResult<{ sessionId: string }>> {
  const storeDb = await requestDb();
  const { data, error } = await storeDb.rpc("open_workout_v1", { p_calendar_workout_id: calendarWorkoutId });
  if (error || !data) return toActionError(error);
  revalidatePath("/app"); // going back shows that the workout is running
  return { ok: true, data: { sessionId: (data as unknown as { id: string }).id } };
}

/** One day of the protein diary. Null takes the day out: writing 0 instead would lower the average in the check-in. */
export async function saveProtein(relationshipId: string, day: string, grams: number | null): Promise<ActionResult<null>> {
  const today = localDate(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today || day < addDaysIso(today, -6)) return { ok: false, code: "invalid_protein_entry", message: "אפשר לרשום את היום ואת ששת הימים שלפניו. כדאי לרענן את העמוד." };
  try {
    if (grams === null) await asUser((db) => db.query("select or_private.remove_protein($1,$2)", [relationshipId, day]));
    else {
      const { error } = await (await requestDb()).rpc("record_protein_v1", { p_relationship_id: relationshipId, p_consumed_on: day, p_grams: grams });
      if (error) return toActionError(error);
    }
  } catch (error) { return toActionError(error as { code?: string; message: string }); }
  revalidatePath("/app");
  return { ok: true, data: null };
}

/** The trainee saw that a new program is ready. */
export async function programSeen(ids: string[]): Promise<ActionResult<null>> {
  if (!Array.isArray(ids) || ids.length > 20 || !ids.every(isUuid)) return toActionError(null);
  try { await asUser((db) => db.query("select public.mark_notification_read_v1(id) from unnest($1::uuid[]) as n(id)", [ids])); }
  catch (error) { return toActionError(error as { code?: string; message: string }); }
  return { ok: true, data: null };
}
