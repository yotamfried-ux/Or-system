"use server";
import { requireCoach } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { localRangeToUtc } from "@/lib/dates";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requestDb } from "@/lib/db/server";
import { toActionError, type ActionResult } from "@/lib/rpc";

/** Marks one pain report's coach notification as read (the backend's only "handled" state for pain reports). */
export async function markPainSeen(relationshipId: string, notificationId: string): Promise<ActionResult<null>> {
  const storeDb = await requestDb();
  const { error } = await storeDb.rpc("mark_notification_read_v1", { p_notification_id: notificationId });
  if (error) return toActionError(error);
  revalidatePath(`/coach/clients/${relationshipId}`); revalidatePath("/coach");
  return { ok: true, data: null };
}

/** T24: start a membership from a published plan version (server snapshots price/terms). */
export async function startMembership(relationshipId: string, planVersionId: string, startsOn: string): Promise<ActionResult<{ id: string }>> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startsOn)) return { ok: false, code: "invalid_date", message: "תאריך התחלה לא תקין." };
  const storeDb = await requestDb();
  const id = randomUUID();
  const { error } = await storeDb.rpc("start_membership_from_plan_v1", { p_membership_id: id, p_plan_version_id: planVersionId, p_relationship_id: relationshipId, p_starts_on: startsOn });
  if (error) return toActionError(error);
  revalidatePath(`/coach/clients/${relationshipId}`);
  return { ok: true, data: { id } };
}

export async function changePlan(id:string,revision:number,plan:string):Promise<ActionResult<null>> {
  const db=await requestDb();
  const {error}=await db.rpc("change_membership_to_plan_v1",{
    p_membership_id:id,p_request_id:randomUUID(),p_expected_revision:revision,
    p_replacement_id:randomUUID(),p_plan_version_id:plan,
  });
  if(error) return toActionError(error);
  revalidatePath("/coach/clients","layout");
  revalidatePath("/app","layout");
  return {ok:true,data:null};
}

export async function renewMembership(
  relationshipId: string,
  membershipId: string,
  revision: number,
  requestId: string,
  months?: number,
): Promise<ActionResult<null>> {
  const db = await requestDb();
  const { error } = await db.rpc("change_membership_v1", {
    p_membership_id: membershipId,
    p_request_id: requestId,
    p_expected_revision: revision,
    p_action: "renew",
    p_payload: months ? { term_months: months } : {},
  });
  if (error) return toActionError(error);
  revalidatePath(`/coach/clients/${relationshipId}`);
  revalidatePath("/coach/clients");
  return { ok: true, data: null };
}

export async function freezeMembership(
  relationshipId: string,
  membershipId: string,
  revision: number,
  requestId: string,
  startsOn: string,
  endsOn: string,
): Promise<ActionResult<null>> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startsOn) || !/^\d{4}-\d{2}-\d{2}$/.test(endsOn)) {
    return { ok: false, code: "invalid_date", message: "תאריכי ההקפאה אינם תקינים." };
  }
  const db = await requestDb();
  const { error } = await db.rpc("change_membership_v1", {
    p_membership_id: membershipId,
    p_request_id: requestId,
    p_expected_revision: revision,
    p_action: "freeze",
    p_payload: { starts_on: startsOn, ends_on: endsOn },
  });
  if (error) return toActionError(error);
  revalidatePath(`/coach/clients/${relationshipId}`);
  revalidatePath("/coach/clients");
  return { ok: true, data: null };
}

export async function cancelMembership(
  relationshipId: string,
  membershipId: string,
  revision: number,
  requestId: string,
  reason: string,
): Promise<ActionResult<null>> {
  if (!reason.trim()) return { ok: false, code: "missing_reason", message: "יש להזין סיבת סיום מסגרת." };
  if (reason.trim().length>500) return toActionError({message:"invalid_restriction"});
  try {
    await asUser(async db=>{
      await db.query("select or_private.finish_membership($1,$2,$3,$4,$5)",
        [relationshipId,membershipId,requestId,revision,reason.trim()]);
    });
  } catch (error) { return toActionError(error instanceof Error ? error : null); }
  revalidatePath(`/coach/clients/${relationshipId}`);
  revalidatePath("/coach/clients");
  return { ok: true, data: null };
}

export async function restrictBookings(
  relationshipId: string,
  actions: string[],
  reason: string,
  requestId: string,
  endsOn?: string,
): Promise<ActionResult<{ id: string }>> {
  if (!reason.trim()) return { ok: false, code: "missing_reason", message: "יש להזין סיבת הגבלה." };
  if (actions.length === 0) return { ok: false, code: "missing_actions", message: "יש לבחור לפחות פעולה מוגבלת אחת." };
  if (endsOn && (!/^\d{4}-\d{2}-\d{2}$/.test(endsOn) || !Number.isFinite(Date.parse(endsOn)) ||
    new Date(endsOn).toISOString().slice(0,10)!==endsOn)) return toActionError({message:"invalid_restriction"});
  const id = requestId;
  const db = await requestDb();
  const { error } = await db.rpc("restrict_bookings_v1", {
    p_id: id,
    p_relationship_id: relationshipId,
    p_actions: actions,
    p_reason: reason.trim(),
    p_starts_at: undefined,
    p_ends_at: endsOn ? localRangeToUtc(endsOn,endsOn).to : undefined,
  });
  if (error) return toActionError(error);
  revalidatePath(`/coach/clients/${relationshipId}`);
  revalidatePath("/coach/clients");
  return { ok: true, data: { id } };
}

export async function liftBookingRestriction(
  restrictionId: string,
  relationshipId: string,
  reason: string,
): Promise<ActionResult<null>> {
  if (!reason.trim()) return { ok: false, code: "missing_reason", message: "יש להזין סיבת שחרור הגבלה." };
  const db = await requestDb();
  const { error } = await db.rpc("lift_booking_restriction_v1", {
    p_id: restrictionId,
    p_reason: reason.trim(),
  });
  if (error) return toActionError(error);
  revalidatePath(`/coach/clients/${relationshipId}`);
  revalidatePath("/coach/clients");
  return { ok: true, data: null };
}

export async function updateCustomerContact(
  relationshipId: string,
  expectedRevision: number,
  data: { full_name: string; email: string; phone: string; city: string },
): Promise<ActionResult<null>> {
  try {
    await asUser(db=>db.query("select or_private.edit_contact($1,$2,$3,$4,$5,$6)",
      [relationshipId,expectedRevision,data.full_name,data.email,data.phone,data.city]));
  } catch (error) { return toActionError(error instanceof Error ? error : null); }
  revalidatePath(`/coach/clients/${relationshipId}`);
  revalidatePath("/coach/clients");
  return { ok: true, data: null };
}

/** A personal schedule for the follow-up questionnaires, in place of the one for everyone. */
export async function saveFollowup(id: string, form: FormData): Promise<ActionResult<null>> {
  await requireCoach();
  const date = String(form.get("date") ?? ""), hour = String(form.get("hour") ?? "");
  if (!/^2[01]\d{2}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}/.test(hour)) return { ok: false, code: "invalid_followup", message: "בדקו את היום ואת השעה של שאלון המעקב." };
  try {
    await asUser((db) => db.query("select or_private.set_followup($1,$2,$3,$4,$5)", [id, date, hour, form.has("weekly"), form.has("enabled")]));
  } catch (error) { return toActionError(error as { message: string; code?: string }); }
  revalidatePath("/coach", "layout");
  return { ok: true, data: null };
}
