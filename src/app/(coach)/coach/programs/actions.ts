"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requestDb } from "@/lib/db/server";
import { asUser } from "@/server/trainee";
import { requireCoach } from "@/lib/session";
import { toActionError, type ActionResult } from "@/lib/rpc";

// R10–R12: publish an immutable version (expected version guards concurrent edits), then optionally assign it.
export async function publishProgram(programId: string, name: string, expectedVersion: number, workouts: unknown, assignTo: string | null, deload:{approved:boolean}|null=null): Promise<ActionResult<{ version: number }>> {
  await requireCoach();
  if(deload && deload.approved!==true) return {ok:false,code:"approval",message:"נדרש אישור המאמנת."};
  const version=expectedVersion+1;
  try {
    await asUser(async db=>{
      await db.query("select public.publish_program_v1($1,$2,$3,$4)",[programId,name,expectedVersion,JSON.stringify(workouts)]);
      if(deload) await db.query("select or_private.approve_deload($1,$2)",[programId,version]);
      if(assignTo) await db.query("select public.assign_program_v1($1,$2,$3,$4)",[randomUUID(),assignTo,programId,version]);
    });
  } catch(e) {
    const error=e as {code:string;message:string};
    if(error.message==="program_revision_conflict") return {ok:false,code:"conflict",message:"פורסמה גרסה חדשה בינתיים. רענני את העמוד."};
    return toActionError(error);
  }
  revalidatePath("/coach/programs");
  return { ok: true, data: { version } };
}

export async function cloneProgram(sourceId: string, sourceVersion: number, name: string): Promise<ActionResult<{ id: string }>> {
  const storeDb = await requestDb();
  const id = randomUUID();
  const { error } = await storeDb.rpc("clone_program_v1", { p_id: id, p_source_id: sourceId, p_source_version: sourceVersion, p_name: name });
  if (error) return toActionError(error);
  revalidatePath("/coach/programs");
  return { ok: true, data: { id } };
}
