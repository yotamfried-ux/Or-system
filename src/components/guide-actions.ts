"use server";
import { requireTrainee } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { revalidatePath } from "next/cache";

export async function remember(stage:"welcome"|"tour") {
  const {relationshipId}=await requireTrainee();
  if(!relationshipId || !["welcome","tour"].includes(stage)) return false;
  await asUser(db=>db.query(`select or_private.remember_guide($1,$2)`,
    [relationshipId,stage==="tour"]));
  return true;
}

export async function setSides(form:FormData) {
  const {relationshipId}=await requireTrainee();
  const sides=[form.get("arm"),form.get("leg")];
  if(!relationshipId || !sides.every(v=>v==="right"||v==="left")) return;
  await asUser(db=>db.query(`select or_private.measurement_sides($1,$2,$3)`,[relationshipId,...sides]));
  revalidatePath("/app/progress");
}

export async function requestDeletion(form:FormData) {
  await requireTrainee();
  await asUser(db=>db.query("select public.request_private_media_deletion_v1($1)",[form.get("id")]));
  revalidatePath("/app/progress");
}
