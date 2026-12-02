"use server";
import { getSession } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { toActionError, type ActionResult } from "@/lib/rpc";

// R25: pain report is transactional server-side; success is shown only after the RPC returns.
export async function reportPain(calendarWorkoutId: string, notes: string, operationId: string): Promise<ActionResult<null>> {
  const s = await getSession();
  if (!s?.relationshipId) return { ok: false, code: "unavailable", message: "אין חשבון מחובר." };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("report_pain_v1", { p_relationship_id: s.relationshipId, p_calendar_workout_id: calendarWorkoutId, p_notes: notes.trim().slice(0, 2000), p_operation_id: operationId });
  if (error) return toActionError(error);
  return { ok: true, data: null };
}
