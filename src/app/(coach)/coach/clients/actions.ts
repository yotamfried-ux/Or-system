"use server";
import {appOrigin} from "@/server/app-origin";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requestDb } from "@/lib/db/server";
import { toActionError } from "@/lib/rpc";
import { deliverInvitation } from "@/server/email";

export type InviteState = { error?: string; link?: string; email?: string; sent?: boolean };

export async function invite(_: InviteState, form: FormData): Promise<InviteState> {
  const email = z.string().trim().email().safeParse(form.get("email"));
  if (!email.success) return { error: "נא להזין כתובת אימייל תקינה." };
  const origin=appOrigin();
  if(!origin) return {error:"כתובת האתר אינה מוגדרת."};
  const storeDb = await requestDb();
  const { data, error } = await storeDb.rpc("create_invitation_v1", { p_email: email.data });
  if (error) return { error: toActionError(error).message };
  revalidatePath("/coach/clients");
  const { id, token } = data as { id: string; token: string };
  const sent = await deliverInvitation({ id, token, email: email.data }).catch(() => false);
  return { link: `${origin}/join?token=${encodeURIComponent(token)}`, email: email.data, sent };
}
