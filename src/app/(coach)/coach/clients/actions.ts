"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requestDb } from "@/lib/db/server";
import { toActionError } from "@/lib/rpc";

export type InviteState = { error?: string; link?: string; email?: string };

export async function invite(_: InviteState, form: FormData): Promise<InviteState> {
  const email = z.string().trim().email().safeParse(form.get("email"));
  if (!email.success) return { error: "נא להזין כתובת אימייל תקינה." };
  const storeDb = await requestDb();
  const { data, error } = await storeDb.rpc("create_invitation_v1", { p_email: email.data });
  if (error) return { error: toActionError(error).message };
  const origin = process.env.NEXT_PUBLIC_APP_URL ?? "http://127.0.0.1:3000";
  revalidatePath("/coach/clients");
  return { link: `${origin}/join?token=${encodeURIComponent((data as { token: string }).token)}`, email: email.data };
}
