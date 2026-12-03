"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { toActionError, type ActionResult } from "@/lib/rpc";

// R10–R12: publish an immutable version (expected version guards concurrent edits), then optionally assign it.
export async function publishProgram(programId: string, name: string, expectedVersion: number, workouts: unknown, assignTo: string | null): Promise<ActionResult<{ version: number }>> {
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("publish_program_v1", { p_id: programId, p_name: name, p_expected_version: expectedVersion, p_workouts: workouts as never });
  if (error) {
    if (error.message === "program_revision_conflict") return { ok: false, code: "conflict", message: "מישהו פרסם גרסה חדשה בינתיים. רענני כדי לראות אותה; השינויים שלך לא נשמרו." };
    return toActionError(error);
  }
  const version = expectedVersion + 1;
  if (assignTo) {
    const { error: aErr } = await supabase.rpc("assign_program_v1", { p_id: randomUUID(), p_program_id: programId, p_program_version: version, p_relationship_id: assignTo });
    if (aErr) return { ok: false, code: aErr.message ?? "assign", message: `הגרסה פורסמה, אבל השיוך נכשל: ${toActionError(aErr).message}` };
  }
  revalidatePath("/coach/programs");
  return { ok: true, data: { version } };
}

export async function cloneProgram(sourceId: string, sourceVersion: number, name: string): Promise<ActionResult<{ id: string }>> {
  const supabase = await supabaseServer();
  const id = randomUUID();
  const { error } = await supabase.rpc("clone_program_v1", { p_id: id, p_source_id: sourceId, p_source_version: sourceVersion, p_name: name });
  if (error) return toActionError(error);
  revalidatePath("/coach/programs");
  return { ok: true, data: { id } };
}
