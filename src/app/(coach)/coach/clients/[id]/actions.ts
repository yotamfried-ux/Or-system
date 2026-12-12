"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { toActionError, type ActionResult } from "@/lib/rpc";

/** Marks one pain report's coach notification as read (the backend's only "handled" state for pain reports). */
export async function markPainSeen(relationshipId: string, notificationId: string): Promise<ActionResult<null>> {
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("mark_notification_read_v1", { p_notification_id: notificationId });
  if (error) return toActionError(error);
  revalidatePath(`/coach/clients/${relationshipId}`); revalidatePath("/coach");
  return { ok: true, data: null };
}

/** T24: start a membership from a published plan version (server snapshots price/terms). */
export async function startMembership(relationshipId: string, planVersionId: string, startsOn: string): Promise<ActionResult<{ id: string }>> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startsOn)) return { ok: false, code: "invalid_date", message: "תאריך התחלה לא תקין." };
  const supabase = await supabaseServer();
  const id = randomUUID();
  const { error } = await supabase.rpc("start_membership_from_plan_v1", { p_membership_id: id, p_plan_version_id: planVersionId, p_relationship_id: relationshipId, p_starts_on: startsOn });
  if (error) return toActionError(error);
  revalidatePath(`/coach/clients/${relationshipId}`);
  return { ok: true, data: { id } };
}

export async function changePlan(id:string,revision:number,plan:string):Promise<ActionResult<null>> {
  const db=await supabaseServer();
  const {error}=await db.rpc("change_membership_to_plan_v1",{
    p_membership_id:id,p_request_id:randomUUID(),p_expected_revision:revision,
    p_replacement_id:randomUUID(),p_plan_version_id:plan,
  });
  if(error) return toActionError(error);
  revalidatePath("/coach/clients","layout");
  revalidatePath("/app","layout");
  return {ok:true,data:null};
}
