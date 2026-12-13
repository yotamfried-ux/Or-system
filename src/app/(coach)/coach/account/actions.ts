"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isValidPassword, MAX_PASSWORD_LENGTH, PASSWORD_RULE_MESSAGE } from "@/lib/auth/password-policy";
import { requireCoach } from "@/lib/session";
import { requestIdentity } from "@/server/auth";

export type FormState = { error?: string; field?: string; ok?: string };
export type EnrolState = FormState & { seed?: string; uri?: string };

const str = (f: FormData, k: string) => String(f.get(k) ?? "");
const reauthError = { throttled_or_invalid: "יותר מדי ניסיונות. אפשר לנסות שוב בעוד כמה דקות.", wrong: "הסיסמה הנוכחית אינה נכונה." } as const;

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireCoach({ passwordChange: true });
  const current = str(form, "current"), next = str(form, "password"), confirm = str(form, "confirm");
  if (!current) return { error: "נא להזין את הסיסמה הנוכחית.", field: "current" };
  if (next.length > MAX_PASSWORD_LENGTH) return { error: "הסיסמה החדשה ארוכה מדי.", field: "password" };
  if (!isValidPassword(next)) return { error: PASSWORD_RULE_MESSAGE, field: "password" };
  if (next !== confirm) return { error: "האימות אינו זהה לסיסמה החדשה.", field: "confirm" };
  const r = await (await requestIdentity()).account.changePassword(current, next);
  if (r === "ok") redirect(s.mustChangePassword ? "/coach" : "/coach/account?password=changed#password");
  if (r === "wrong" || r === "throttled_or_invalid") return { error: reauthError[r], field: "current" };
  if (r === "same") return { error: "הסיסמה החדשה זהה לנוכחית. כדאי לבחור סיסמה אחרת.", field: "password" };
  if (r === "weak") return { error: PASSWORD_RULE_MESSAGE, field: "password" };
  redirect("/login");
}

export async function signOutOthers(): Promise<void> {
  await requireCoach();
  await (await requestIdentity()).account.signOutOthers();
  revalidatePath("/coach/account");
  redirect("/coach/account?devices=signedout#devices");
}

export async function beginFactor(_: EnrolState, form: FormData): Promise<EnrolState> {
  const s = await requireCoach();
  if (!s.caps.owner) return { error: "אימות דו-שלבי זמין לחשבון בעלת העסק." };
  const { account } = await requestIdentity();
  const state = await account.factorState();
  const r = await account.beginFactor(str(form, "current"), state.enrolled, s.caps.step_up);
  if ("error" in r) {
    if (r.error === "step_up") return { error: "כדי להחליף אפליקציה צריך קודם לאמת קוד מהאפליקציה הנוכחית (בחלק \"אימות לפעולות רגישות\")." };
    if (r.error === "signed_out") redirect("/login");
    return { error: reauthError[r.error as keyof typeof reauthError] ?? "לא ניתן להתחיל כרגע. אפשר לנסות שוב.", field: "current" };
  }
  return { seed: r.seed, uri: r.uri };
}

export async function confirmFactor(_: FormState, form: FormData): Promise<FormState> {
  await requireCoach();
  const ok = await (await requestIdentity()).account.confirmFactor(str(form, "otp").trim());
  if (!ok) return { error: "הקוד לא אומת. כדאי לוודא שהשעה בטלפון מכוונת אוטומטית, להמתין לקוד הבא ולנסות שוב.", field: "otp" };
  redirect("/coach/account?factor=enrolled#factor");
}

export async function cancelFactor(): Promise<void> {
  await requireCoach();
  await (await requestIdentity()).account.cancelFactor();
  redirect("/coach/account#factor");
}

export async function verifyFactor(form: FormData): Promise<void> {
  const s = await requireCoach();
  const ok = s.caps.owner && await (await requestIdentity()).auth.stepUp(str(form, "otp").trim());
  redirect(ok ? "/coach/account?verified=1#factor" : "/coach/account?factor=failed#factor");
}

export async function requestEmailChange(_: FormState, form: FormData): Promise<FormState> {
  await requireCoach();
  const r = await (await requestIdentity()).account.requestEmailChange(str(form, "current"), str(form, "email"));
  if (r === "invalid") return { error: "נא להזין כתובת אימייל תקינה.", field: "email" };
  if (r === "same") return { error: "זו כבר הכתובת של החשבון.", field: "email" };
  if (r === "wrong" || r === "throttled_or_invalid") return { error: reauthError[r], field: "current" };
  if (r === "signed_out") redirect("/login");
  if (r === "sent_unverified") return { error: "לא הצלחנו לשלוח אימייל אישור כרגע, ולכן הכתובת לא שונתה. אפשר לנסות שוב מאוחר יותר.", field: "form" };
  return { ok: "שלחנו קישור אישור לכתובת החדשה (בתוקף ל-30 דקות). הכתובת תשתנה רק אחרי האישור." };
}
