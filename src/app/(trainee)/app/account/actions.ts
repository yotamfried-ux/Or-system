"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requestDb } from "@/lib/db/server";
import { toActionError, type ActionResult } from "@/lib/rpc";

/** U12: trainee requests (or withdraws) cancellation; notice deadlines are computed by the server. */
export async function membershipRequest(membershipId: string, revision: number, action: "request_cancellation" | "withdraw_cancellation", requestId: string): Promise<ActionResult<null>> {
  if (action !== "request_cancellation" && action !== "withdraw_cancellation") return toActionError(null);
  const storeDb = await requestDb();
  const { error } = await storeDb.rpc("change_membership_v1", { p_membership_id: membershipId, p_request_id: requestId, p_expected_revision: revision, p_action: action, p_payload: {} });
  if (error) return error.message === "cancellation_already_pending_or_lapsed" ? { ok: false, code: error.message, message: "כבר קיימת בקשת ביטול, או שהמסגרת הסתיימה." } : toActionError(error);
  revalidatePath("/app/account");
  return { ok: true, data: null };
}

const kinds = ["access", "export", "correction", "deletion", "restriction", "objection"] as const;
/** U21: privacy/data-subject request; decided by the business owner (decide_privacy_request_v1). */
export async function privacyRequest(kind: string, details: string): Promise<ActionResult<null>> {
  if (!(kinds as readonly string[]).includes(kind) || details.length > 2000) return { ok: false, code: "invalid", message: "צריך לבחור סוג בקשה." };
  const storeDb = await requestDb();
  const { error } = await storeDb.rpc("submit_privacy_request_v1", { p_id: randomUUID(), p_kind: kind, ...(details.trim() ? { p_details: details.trim() } : {}) });
  if (error) return toActionError(error);
  revalidatePath("/app/account");
  return { ok: true, data: null };
}

/** Regret is allowed as long as the request was not decided. The database settles a decision made at the same moment. */
export async function withdrawPrivacyRequest(id: string): Promise<ActionResult<null>> {
  const storeDb = await requestDb();
  const { data, error } = await storeDb.rpc("withdraw_privacy_request_v1", { p_id: id });
  if (error) return toActionError(error);
  revalidatePath("/app/account/privacy");
  if ((data as { state?: string } | null)?.state !== "withdrawn") return { ok: false, code: "decided", message: "הבקשה כבר טופלה, ולכן אי אפשר לבטל אותה." };
  return { ok: true, data: null };
}
