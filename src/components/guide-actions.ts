"use server";
import { requireTrainee } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { revalidatePath } from "next/cache";

export async function remember(stage:"welcome"|"tour") {
  const {relationshipId}=await requireTrainee();
  if(!relationshipId || !["welcome","tour"].includes(stage)) return false;
  await asUser(db=>db.query(`insert into public.trainee_preferences as p(relationship_id,welcome_seen,tour_seen)
    values($1,true,$2) on conflict(relationship_id) do update set welcome_seen=true,tour_seen=p.tour_seen or excluded.tour_seen`,
    [relationshipId,stage==="tour"]));
  return true;
}

export async function setSides(form:FormData) {
  const {relationshipId}=await requireTrainee();
  const sides=[form.get("arm"),form.get("leg")];
  if(!relationshipId || !sides.every(v=>v==="right"||v==="left")) return;
  await asUser(db=>db.query(`insert into public.trainee_preferences as p(relationship_id,arm,leg)
    values($1,$2,$3) on conflict(relationship_id) do update set arm=excluded.arm,leg=excluded.leg
    where p.arm is null and p.leg is null`,[relationshipId,...sides]));
  revalidatePath("/app/progress");
}

export async function requestDeletion(form:FormData) {
  await requireTrainee();
  await asUser(db=>db.query("select public.request_private_media_deletion_v1($1)",[form.get("id")]));
  revalidatePath("/app/progress");
}
