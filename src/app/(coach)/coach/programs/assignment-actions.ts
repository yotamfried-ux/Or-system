"use server";
import { revalidatePath } from "next/cache";
import { asUser } from "@/server/trainee";
import { requireCoach } from "@/lib/session";
import { isUuid } from "@/lib/uuid";
import { toActionError, type ActionResult } from "@/lib/rpc";
import { assignmentImpact, endingImpact, type Impact, type Planned } from "@/server/coach-training";

export type Outcome = { moved: number; kept: { id: string; name: string | null; key: string; scheduled_at: string }[] };
const gone = { ok: false as const, code: "gone", message: "התוכנית או המתאמנת לא נמצאו. רענני את העמוד." };
const refresh = () => { for (const path of ["/coach/programs", "/coach/clients", "/coach/calendar", "/coach"]) revalidatePath(path, "layout"); };

export async function loadImpact(relationshipId: string, programId: string, version: number | null = null, keys: string[] | null = null): Promise<ActionResult<Impact>> {
  await requireCoach();
  if (!isUuid(relationshipId) || !isUuid(programId)) return gone;
  try {
    const impact = await asUser((db) => assignmentImpact(db, relationshipId, programId, version, keys));
    return impact ? { ok: true, data: impact } : gone;
  } catch (error) { return toActionError(error as { code?: string; message?: string }); }
}

/** `replaces` are the assignments the coach saw and confirmed; the database refuses when they are no longer the active ones.
 *  The page is refreshed when the dialog closes: refreshing now would take away the dialog that tells what happened. */
export async function assignProgram(requestId: string, relationshipId: string, programId: string, version: number, replaces: string[]): Promise<ActionResult<Outcome>> {
  await requireCoach();
  if (![requestId, relationshipId, programId, ...replaces].every(isUuid)) return gone;
  try {
    const { rows } = await asUser((db) => db.query<{ r: Outcome }>("select public.replace_program_assignment_v1($1,$2,$3,$4,$5::uuid[]) r", [requestId, relationshipId, programId, version, replaces]));
    return { ok: true, data: rows[0].r };
  } catch (error) { return toActionError(error as { code?: string; message?: string }); }
}

export async function loadEnding(assignmentId: string): Promise<ActionResult<Omit<Planned, "matches">[]>> {
  await requireCoach();
  if (!isUuid(assignmentId)) return gone;
  try {
    const ending = await asUser((db) => endingImpact(db, assignmentId));
    return ending ? { ok: true, data: ending.planned.map(({ id, name, at }) => ({ id, name, at })) } : gone;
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

export async function archiveProgram(programId: string, archived: boolean): Promise<ActionResult<null>> {
  await requireCoach();
  if (!isUuid(programId)) return gone;
  try {
    await asUser((db) => db.query("select public.set_program_archived_v1($1,$2)", [programId, archived]));
    refresh();
    return { ok: true, data: null };
  } catch (error) { return toActionError(error as { code?: string; message?: string }); }
}
