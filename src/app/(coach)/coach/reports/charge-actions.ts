"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { asUser } from "@/server/trainee";
import { isUuid } from "@/lib/uuid";
import { METHOD_LABELS } from "@/lib/payment-methods";
import { toActionError, type ActionResult } from "@/lib/rpc";

async function run(sql: string, values: unknown[], relationshipId: string): Promise<ActionResult<null>> {
  try {
    await asUser((db) => db.query(sql, values));
    revalidatePath("/coach/reports");
    if (isUuid(relationshipId)) revalidatePath(`/coach/clients/${relationshipId}`);
    return { ok: true, data: null };
  } catch (error) { return toActionError(error as { code?: string; message?: string }); }
}
const wrong = () => toActionError({ message: "invalid_payment_input" });

/** Exactly the expected amount. The server refuses any other one here. */
export async function receiveCharge(x: { paymentId: string; chargeId: string; relationshipId: string; expectedMinor: number; method: string; receivedOn: string; reference?: string }) {
  if (!isUuid(x.paymentId) || !isUuid(x.chargeId) || !Number.isSafeInteger(x.expectedMinor) || !Object.hasOwn(METHOD_LABELS, x.method) || !/^\d{4}-\d{2}-\d{2}$/.test(x.receivedOn)) return wrong();
  return run("select or_private.confirm_charge($1,$2,$3,$4,$5,$6)", [x.paymentId, x.chargeId, x.expectedMinor, x.method, x.receivedOn, x.reference?.trim() || null], x.relationshipId);
}
export async function undoReceipt(paymentId: string, relationshipId: string) {
  return isUuid(paymentId) ? run("select or_private.undo_receipt($1)", [paymentId], relationshipId) : wrong();
}
/** A period from before payments were followed here: nothing to collect, or still owed. Neither counted anywhere until now. */
export async function dismissCharge(changeId: string, chargeId: string, relationshipId: string, revision: number) {
  return isUuid(changeId) && isUuid(chargeId) && Number.isSafeInteger(revision) ? run("select or_private.dismiss_charge($1,$2,$3)", [changeId, chargeId, revision], relationshipId) : wrong();
}
export async function chargeOwed(chargeId: string, relationshipId: string, owed: boolean) {
  return isUuid(chargeId) ? run("select or_private.charge_owed($1,$2)", [chargeId, owed === true], relationshipId) : wrong();
}
/** Decides what one charge is, and for a renewal also what the next ones will be. */
export async function setChargeAmount(x: { changeId?: string; chargeId: string; relationshipId: string; revision: number; amount: string; renewals: boolean; reason: string }): Promise<ActionResult<{ id: string }>> {
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(x.amount.trim()) || !x.reason.trim() || !isUuid(x.chargeId)) return toActionError({ message: "invalid_charge_change" });
  const id = x.changeId && isUuid(x.changeId) ? x.changeId : randomUUID();
  const r = await run("select or_private.adjust_charge($1,$2,$3,$4,$5,$6)", [id, x.chargeId, x.revision, Math.round(Number(x.amount) * 100), x.renewals, x.reason], x.relationshipId);
  return r.ok ? { ok: true, data: { id } } : r;
}
export async function undoChargeAmount(changeId: string, relationshipId: string) {
  return isUuid(changeId) ? run("select or_private.undo_charge_change($1)", [changeId], relationshipId) : wrong();
}
