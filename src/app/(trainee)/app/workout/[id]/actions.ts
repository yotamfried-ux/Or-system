"use server";
import { getSession } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { toActionError, type ActionResult } from "@/lib/rpc";

// R25: pain report is transactional server-side; success is shown only after the RPC returns.
export async function reportPain(calendarWorkoutId: string, notes: string, operationId: string): Promise<ActionResult<null>> {
  const s = await getSession();
  if (!s?.relationshipId) return { ok: false, code: "unavailable", message: "אין חשבון מחובר." };
  const storeDb = await requestDb();
  const { error } = await storeDb.rpc("report_pain_v1", { p_relationship_id: s.relationshipId, p_calendar_workout_id: calendarWorkoutId, p_notes: notes.trim().slice(0, 2000), p_operation_id: operationId });
  if (error) return toActionError(error);
  return { ok: true, data: null };
}

import { asUser, readPage } from "@/server/trainee";
import { z } from "zod";
import { loadWorkout, workoutChoices } from "@/lib/workout/load";
import type { QueuedOp } from "@/lib/workout/queue";
import { requireService } from "@/lib/session";
import { workoutSummary } from "@/server/workout-summary";

export async function sync(op:QueuedOp) {
  await requireService();
  const db=await requestDb();
  const {data,error}=await db.rpc("sync_workout_v1",{
    p_session_id:op.sessionId,p_operation_id:op.opId,p_base_revision:op.baseRevision??0,p_command:op.command as never,
  });
  return {data,error:error ? {code:error.code,message:error.message}:null};
}

export async function canonical(calendarWorkoutId:string) {
  await requireService();
  const workout = await loadWorkout(calendarWorkoutId);
  return "sessionId" in workout ? workout : null;
}

/** For the end of a workout, once the server has saved it. */
export async function summary(calendarWorkoutId:string) {
  const { relationshipId } = await requireService(), id = z.uuid().parse(calendarWorkoutId);
  return relationshipId ? readPage(async () => {
    const workout = await loadWorkout(id);
    return "sessionId" in workout ? workoutSummary(workout, relationshipId) : null;
  }) : null;
}

export async function choices(sessionId:string,itemId:string|null,page:number) {
  await requireService();
  z.uuid().parse(sessionId);
  z.uuid().nullable().parse(itemId);
  z.int().min(1).max(2147483647).parse(page);
  return asUser(client=>workoutChoices(client,sessionId,itemId,page));
}
