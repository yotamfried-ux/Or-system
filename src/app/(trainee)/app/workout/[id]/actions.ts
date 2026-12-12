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

import type { QueuedOp } from "@/lib/workout/queue";
import { requireTrainee } from "@/lib/session";

export async function sync(op:QueuedOp) {
  await requireTrainee();
  const db=await supabaseServer();
  const {data,error}=await db.rpc("sync_workout_v1",{
    p_session_id:op.sessionId,p_operation_id:op.opId,p_base_revision:op.baseRevision??0,p_command:op.command as never,
  });
  return {data,error:error ? {code:error.code,message:error.message}:null};
}

export async function canonical(id:string) {
  await requireTrainee();
  const db=await supabaseServer();
  const {data:session}=await db.from("workout_sessions").select("revision, state").eq("id",id).single();
  const {data:sets}=await db.from("workout_sets").select("item_id, ordinal, weight_kg, reps, completed").eq("session_id",id);
  return {session,sets};
}
