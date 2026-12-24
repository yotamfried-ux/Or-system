"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requestDb } from "@/lib/db/server";
import { asUser } from "@/server/trainee";
import { requireCoach } from "@/lib/session";
import { toActionError, type ActionResult } from "@/lib/rpc";
import type { Outcome } from "./assignment-actions";

// R10–R12: publish an immutable version (expected version guards concurrent edits), then optionally assign it.
export async function publishProgram(programId: string, name: string, expectedVersion: number, workouts: unknown, assignTo: string | null, deload:{approved:boolean}|null=null, template:{approved:boolean;revision:number}|null=null, replaces:string[]=[]): Promise<ActionResult<{ version: number; assigned: Outcome|null }>> {
  await requireCoach();
  if((deload && deload.approved!==true) || (template && template.approved!==true)) return {ok:false,code:"approval",message:"נדרש אישור המאמנת."};
  const version=expectedVersion+1;
  let assigned:Outcome|null=null;
  try {
    await asUser(async db=>{
      if(template){
        if(expectedVersion!==0||deload) throw Error("invalid_template");
        await db.query("select or_private.publish_training_draft($1,$2,$3)",[programId,template.revision,template.approved]);
      } else await db.query("select public.publish_program_v1($1,$2,$3,$4)",[programId,name,expectedVersion,JSON.stringify(workouts)]);
      if(deload) await db.query("select or_private.approve_deload($1,$2)",[programId,version]);
      if(assignTo) assigned=(await db.query<{r:Outcome}>("select public.replace_program_assignment_v1($1,$2,$3,$4,$5::uuid[]) r",[randomUUID(),assignTo,programId,version,replaces])).rows[0].r;
    });
  } catch(e) {
    const error=e as {code:string;message:string};
    if(error.message==="exercise_changed_review_again") return {ok:false,code:"conflict",message:"פרטי התרגילים השתנו. יש לשמור ולבדוק מחדש את הטיוטה."};
    if(error.message==="stale_revision"||error.message==="program_revision_conflict") return {ok:false,code:"conflict",message:"פורסמה גרסה חדשה בינתיים. רענני את העמוד."};
    if(error.message==="exercise_not_found") {
      const ids=[...new Set(JSON.stringify(workouts).match(/(?<="exercise_id":")[0-9a-f-]{36}/g)??[])];
      const names=await asUser(async db=>(await db.query<{name:string}>("select name from public.exercises where id=any($1::uuid[]) and archived_at is not null order by name",[ids])).rows.map(r=>r.name)).catch(()=>[]);
      if(names.length) return {ok:false,code:"exercise_archived",message:`התרגילים האלה הועברו לארכיון: ${names.join(", ")}. מחליפים או מסירים אותם, או מחזירים אותם מהארכיון, ומפרסמים שוב.`};
    }
    return toActionError(error);
  }
  revalidatePath("/coach/programs");
  return { ok: true, data: { version, assigned } };
}

export async function cloneProgram(sourceId: string, sourceVersion: number, name: string): Promise<ActionResult<{ id: string }>> {
  const storeDb = await requestDb();
  const id = randomUUID();
  const { error } = await storeDb.rpc("clone_program_v1", { p_id: id, p_source_id: sourceId, p_source_version: sourceVersion, p_name: name });
  if (error) return toActionError(error);
  revalidatePath("/coach/programs");
  return { ok: true, data: { id } };
}

export async function saveTemplate(id:string,revision:number,name:string,workouts:unknown,who:string,kind:string):Promise<ActionResult<{revision:number}>> {
  await requireCoach();
  try {
    const result=await asUser(db=>db.query<{revision:number}>(
      "select or_private.save_training_draft($1,$2,$3,$4,$5,$6) revision",
      [id,revision,name,JSON.stringify(workouts),who,kind]));
    revalidatePath("/coach/programs");
    return {ok:true,data:result.rows[0]};
  } catch(e) {
    return (e as {code?:string}).code==="40001" ?
      {ok:false,code:"conflict",message:"הטיוטה עודכנה במקום אחר. רענני ובדקי את הגרסה לפני עריכה."}:
      {ok:false,code:"draft_failed",message:"שמירת הטיוטה נכשלה. בדקי את התרגילים והסטים."};
  }
}
