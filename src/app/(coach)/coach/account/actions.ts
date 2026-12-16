"use server";
import { redirect } from "next/navigation";
import { requireCoach } from "@/lib/session";
import { requestIdentity } from "@/server/auth";

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

/** Owner step-up: a fresh code from her own authenticator, required before sensitive actions (15 minutes). */
export async function verifyFactor(form: FormData): Promise<void> {
  const s = await requireCoach();
  const ok = s.caps.owner && await (await requestIdentity()).auth.stepUp(str(form, "otp").trim());
  redirect(ok ? "/coach/account?verified=1#factor" : "/coach/account?factor=failed#factor");
}
