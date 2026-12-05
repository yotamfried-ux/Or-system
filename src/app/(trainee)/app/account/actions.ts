"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { toActionError, type ActionResult } from "@/lib/rpc";

/** U12: trainee requests (or withdraws) cancellation; notice deadlines are computed by the server. */
export async function membershipRequest(membershipId: string, revision: number, action: "request_cancellation" | "withdraw_cancellation"): Promise<ActionResult<null>> {
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("change_membership_v1", { p_membership_id: membershipId, p_request_id: randomUUID(), p_expected_revision: revision, p_action: action, p_payload: {} });
  if (error) return error.message === "cancellation_already_pending_or_lapsed" ? { ok: false, code: error.message, message: "כבר קיימת בקשת ביטול, או שהמסגרת הסתיימה." } : toActionError(error);
  revalidatePath("/app/account");
  return { ok: true, data: null };
}

const kinds = ["access", "export", "correction", "deletion", "restriction", "objection"] as const;
/** U21: privacy/data-subject request; decided by the business owner (decide_privacy_request_v1). */
export async function privacyRequest(kind: string, details: string): Promise<ActionResult<null>> {
  if (!(kinds as readonly string[]).includes(kind) || details.length > 2000) return { ok: false, code: "invalid", message: "צריך לבחור סוג בקשה." };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("submit_privacy_request_v1", { p_id: randomUUID(), p_kind: kind, ...(details.trim() ? { p_details: details.trim() } : {}) });
  if (error) return toActionError(error);
  revalidatePath("/app/account");
  return { ok: true, data: null };
}
