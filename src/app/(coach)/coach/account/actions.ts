"use server";
import { redirect } from "next/navigation";
import { requireCoach } from "@/lib/session";
import { requestIdentity } from "@/server/auth";
import type { ActionResult } from "@/lib/rpc";

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

/** Owner step-up: a fresh code from her own authenticator, required before sensitive actions (15 minutes). */
export async function verifyFactor(form: FormData): Promise<void> {
  const s = await requireCoach();
  const ok = s.caps.owner && await (await requestIdentity()).auth.stepUp(str(form, "otp").trim());
  redirect(ok ? "/coach/account?verified=1#factor" : "/coach/account?factor=failed#factor");
}

/** The same check, answered in place. */
export async function confirmCode(code: string): Promise<ActionResult<null>> {
  const s = await requireCoach();
  if (!s.caps.owner) return { ok: false, code: "owner_required", message: "פעולה זו זמינה רק לבעלת העסק." };
  return await (await requestIdentity()).auth.stepUp(String(code)) ? { ok: true, data: null }
    : { ok: false, code: "invalid_code", message: "הקוד לא אומת. כדאי להמתין לקוד הבא ולנסות שוב." };
}
