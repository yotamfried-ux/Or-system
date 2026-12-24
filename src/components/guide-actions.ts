"use server";
import { requireTrainee } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/uuid";
import { toActionError, type ActionResult } from "@/lib/rpc";

export async function remember(stage:"welcome"|"tour") {
  const {relationshipId}=await requireTrainee();
  if(!relationshipId || !["welcome","tour"].includes(stage)) return false;
  await asUser(db=>db.query(`select or_private.remember_guide($1,$2)`,
    [relationshipId,stage==="tour"]));
  return true;
}

export async function requestDeletion(id:string):Promise<ActionResult<null>> {
  await requireTrainee();
  if(!isUuid(id)) return toActionError(null);
  try { await asUser(db=>db.query("select public.request_private_media_deletion_v1($1)",[id])); }
  catch(error) { return toActionError(error as {message:string;code?:string}); }
  revalidatePath("/app/progress");
  return {ok:true,data:null};
}

export async function setSharing(id:string,shared:boolean):Promise<ActionResult<null>> {
  await requireTrainee();
  if(!isUuid(id)||typeof shared!=="boolean") return toActionError(null);
  try { await asUser(db=>db.query("select public.set_private_media_sharing_v1($1,$2)",[id,shared])); }
  catch(error) { return toActionError(error as {message:string;code?:string}); }
  revalidatePath("/app/progress");
  return {ok:true,data:null};
}
