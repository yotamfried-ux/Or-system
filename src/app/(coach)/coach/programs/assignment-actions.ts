"use server";
import { revalidatePath } from "next/cache";
import { asUser } from "@/server/trainee";
import { requireCoach } from "@/lib/session";
import { isUuid } from "@/lib/uuid";
import { toActionError, type ActionResult } from "@/lib/rpc";
import { endingImpact, type Planned } from "@/server/coach-training";

const gone = { ok: false as const, code: "gone", message: "התוכנית או המתאמנת לא נמצאו. רענני את העמוד." };
const refresh = () => { for (const path of ["/coach/programs", "/coach/clients", "/coach/calendar", "/coach"]) revalidatePath(path, "layout"); };

export async function loadEnding(assignmentId: string): Promise<ActionResult<Planned[]>> {
  await requireCoach();
  if (!isUuid(assignmentId)) return gone;
  try {
    const ending = await asUser((db) => endingImpact(db, assignmentId));
    return ending ? { ok: true, data: ending.planned } : gone;
  } catch (error) { return toActionError(error as { code?: string; message?: string }); }
}

export async function endAssignment(assignmentId: string): Promise<ActionResult<null>> {
  await requireCoach();
  if (!isUuid(assignmentId)) return gone;
  try {
    await asUser((db) => db.query("select public.end_program_assignment_v1($1)", [assignmentId]));
    refresh();
    return { ok: true, data: null };
  } catch (error) { return toActionError(error as { code?: string; message?: string }); }
}
