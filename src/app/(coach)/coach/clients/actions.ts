"use server";
import {appOrigin} from "@/server/app-origin";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requestDb } from "@/lib/db/server";
import { toActionError } from "@/lib/rpc";
import { deliverInvitation } from "@/server/email";
import { asUser } from "@/server/trainee";
import { isUuid } from "@/lib/uuid";
import type { ActionResult } from "@/lib/rpc";

export type InviteState = { error?: string; known?: { name: string; href: string }; link?: string; email?: string; sent?: boolean };
type Known = { self?: boolean; relationship?: string; name?: string | null };

export async function invite(_: InviteState, form: FormData): Promise<InviteState> {
  const email = z.string().trim().email().safeParse(form.get("email"));
  if (!email.success) return { error: "נא להזין כתובת אימייל תקינה." };
  return send(email.data);
}

async function send(address: string): Promise<InviteState> {
  const origin=appOrigin();
  if(!origin) return {error:"כתובת האתר אינה מוגדרת."};
  // Only the coach's own people are named. An address that belongs to anyone else gets an ordinary invitation.
  const known = await asUser(async db => (await db.query<{ known: Known | null }>("select or_private.invitee_known($1) known", [address])).rows[0].known);
  if (known?.self) return { error: "זו הכתובת של החשבון שלך. להזמנה צריך את הכתובת של המתאמנת." };
  if (known?.relationship) return { error: "אין צורך בהזמנה. הכתובת הזו כבר שייכת ללקוחה פעילה:", known: { name: known.name || "מתאמנת", href: `/coach/clients/${known.relationship}` } };
  const storeDb = await requestDb();
  const { data, error } = await storeDb.rpc("create_invitation_v1", { p_email: address });
  if (error) return { error: toActionError(error).message };
  revalidatePath("/coach/clients");
  const { id, token } = data as { id: string; token: string };
  const sent = await deliverInvitation({ id, token, email: address }).catch(() => false);
  return { link: `${origin}/join?token=${encodeURIComponent(token)}`, email: address, sent };
}

/** A fresh invitation to an address that already has one waiting. The earlier link keeps working until its own date. */
export async function inviteAgain(id: string): Promise<InviteState> {
  const row = isUuid(id) ? await asUser(async db => (await db.query<{ email: string | null }>("select email from or_private.my_invitations() where id=$1", [id])).rows[0]) : null;
  if (!row?.email) return { error: "ההזמנה כבר לא ממתינה. רעננו את העמוד." };
  return send(row.email);
}

export async function cancelInvitation(id: string): Promise<ActionResult<null>> {
  if (!isUuid(id)) return toActionError({ message: "invitation_missing" });
  try { await asUser(db => db.query("select or_private.cancel_invitation($1)", [id])); }
  catch (error) { return toActionError(error as { code?: string; message?: string }); }
  revalidatePath("/coach/clients");
  return { ok: true, data: null };
}
