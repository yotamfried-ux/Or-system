"use server";
import { asUser } from "@/server/trainee";
import { revalidatePath } from "next/cache";
import { requireCoach } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { toActionError, type ActionResult } from "@/lib/rpc";

const ALLOWED_METHODS = new Set([
  "cash", "bank_transfer", "bit", "paybox", "check", "card_external", "other",
]);

function revalidateFinance(relationshipId?: string | null) {
  revalidatePath("/coach/reports");
  if (relationshipId) revalidatePath(`/coach/clients/${relationshipId}`);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function ledgerReceipt(kind:"payment"|"refund",id:string) {
  const owner = await requireCoach();
  if (!owner.caps.owner || !UUID_RE.test(id)) throw Error("invalid_operation");
  return asUser(async db=>(await db.query<{recorded:boolean}>(
    "select or_private.ledger_receipt($1,$2) recorded",[kind,id]
  )).rows[0].recorded);
}

export async function recordPaymentAction(input: {
  idempotencyKey: string;
  relationshipId: string;
  membershipId?: string | null;
  amountMajor: number;
  currency?: string;
  method: string;
  externalReference: string;
  receivedOn: string;
  note?: string;
}): Promise<ActionResult<{ id: string }>> {
  const s = await requireCoach();
  if (!s.caps.owner) return { ok: false, code: "owner_required", message: "פעולה זו זמינה רק לבעלת העסק." };
  if (!input.relationshipId) return { ok: false, code: "invalid_input", message: "יש לבחור מתאמנת." };
  const amountMinor = Math.round(Number(input.amountMajor) * 100);
  if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
    return { ok: false, code: "invalid_amount", message: "יש להזין סכום חיובי." };
  }
  if (!ALLOWED_METHODS.has(input.method)) {
    return { ok: false, code: "invalid_method", message: "אמצעי תשלום לא תקין." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.receivedOn)) {
    return { ok: false, code: "invalid_date", message: "תאריך קבלה לא תקין." };
  }
  const ref = input.externalReference.trim();
  if (!ref) return { ok: false, code: "missing_reference", message: "יש להזין אסמכתא / מספר קבלה." };

  const id = input.idempotencyKey;
  if (!UUID_RE.test(id)) return {ok:false,code:"invalid_operation",message:"מזהה הפעולה לא תקין."};
  const db = await requestDb();
  const { error } = await db.rpc("record_payment_v1", {
    p_payment_id: id,
    p_relationship_id: input.relationshipId,
    p_membership_id: (input.membershipId || null) as unknown as string,
    p_amount_minor: amountMinor,
    p_currency: (input.currency || "ILS").toUpperCase(),
    p_method: input.method,
    p_external_reference: ref,
    p_received_on: input.receivedOn,
    p_note: input.note?.trim() || undefined,
  });
  if (error) return toActionError(error);
  revalidateFinance(input.relationshipId);
  return { ok: true, data: { id } };
}

export async function recordRefundAction(input: {
  idempotencyKey: string;
  paymentId: string;
  relationshipId?: string | null;
  amountMajor: number;
  refundedOn: string;
  reason: string;
}): Promise<ActionResult<{ id: string }>> {
  const s = await requireCoach();
  if (!s.caps.owner) return { ok: false, code: "owner_required", message: "פעולה זו זמינה רק לבעלת העסק." };
  const amountMinor = Math.round(Number(input.amountMajor) * 100);
  if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
    return { ok: false, code: "invalid_amount", message: "יש להזין סכום החזר חיובי." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.refundedOn)) {
    return { ok: false, code: "invalid_date", message: "תאריך החזר לא תקין." };
  }
  if (!input.reason.trim()) return { ok: false, code: "missing_reason", message: "יש להזין סיבת החזר." };

  const id = input.idempotencyKey;
  if (!UUID_RE.test(id)) return {ok:false,code:"invalid_operation",message:"מזהה הפעולה לא תקין."};
  const db = await requestDb();
  const { error } = await db.rpc("record_refund_v1", {
    p_refund_id: id,
    p_payment_id: input.paymentId,
    p_amount_minor: amountMinor,
    p_refunded_on: input.refundedOn,
    p_reason: input.reason.trim(),
  });
  if (error) return toActionError(error);
  revalidateFinance(input.relationshipId);
  return { ok: true, data: { id } };
}

export async function reverseLedgerEntryAction(input: {
  kind: "payment" | "refund";
  id: string;
  relationshipId?: string | null;
  reason: string;
}): Promise<ActionResult<null>> {
  const s = await requireCoach();
  if (!s.caps.owner) return { ok: false, code: "owner_required", message: "פעולה זו זמינה רק לבעלת העסק." };
  if (!input.reason.trim()) return { ok: false, code: "missing_reason", message: "יש להזין סיבת ביטול ליומן הביקורת." };

  const db = await requestDb();
  const { error } = await db.rpc("reverse_ledger_entry_v1", {
    p_kind: input.kind,
    p_id: input.id,
    p_reason: input.reason.trim(),
  });
  if (error) return toActionError(error);
  revalidateFinance(input.relationshipId);
  return { ok: true, data: null };
}
