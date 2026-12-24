"use server";
// Shared "החשבון שלי" actions for every role. Authorization comes from the server session only; the area an action
// returns to is derived from the account's database role, never from the submitted form.
import { cleanPhone, validPhone } from "@/lib/phone";
import type { PublicKeyCredentialCreationOptionsJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { FIRST_PASSWORD_PATH, getAnySession, type SessionContext } from "@/lib/session";
import { isValidPassword, MAX_PASSWORD_LENGTH, PASSWORD_RULE_MESSAGE } from "@/lib/auth/password-policy";
import { requestIdentity } from "@/server/auth";
import { requestDb } from "@/lib/db/server";

export type FormState = { error?: string; field?: string; ok?: string };
export type EnrolState = FormState & { seed?: string; uri?: string };

const str = (f: FormData, k: string) => String(f.get(k) ?? "");
const reauthError = { throttled_or_invalid: "יותר מדי ניסיונות. אפשר לנסות שוב בעוד כמה דקות.", wrong: "הסיסמה הנוכחית אינה נכונה." } as const;

/** Signed-in account; while a temporary password is in use only the password change may run. */
async function accountSession(opts?: { passwordChange?: boolean }): Promise<SessionContext> {
  const s = await getAnySession();
  if (!s) redirect("/login");
  if (s.mustChangePassword && !opts?.passwordChange) redirect(FIRST_PASSWORD_PATH);
  return s;
}
const base = (s: SessionContext) => (s.role === "coach" ? "/coach/account" : "/app/account");
/** The authenticator serves the owner's step-up for sensitive actions. Trainees sign in with a password alone. */
const factorAllowed = (s: SessionContext) => s.role === "coach" && s.caps.owner;

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  const s = await accountSession({ passwordChange: true });
  const current = str(form, "current"), next = str(form, "password"), confirm = str(form, "confirm");
  if (!current) return { error: "נא להזין את הסיסמה הנוכחית.", field: "current" };
  if (next.length > MAX_PASSWORD_LENGTH) return { error: "הסיסמה החדשה ארוכה מדי.", field: "password" };
  if (!isValidPassword(next)) return { error: PASSWORD_RULE_MESSAGE, field: "password" };
  if (next !== confirm) return { error: "האימות אינו זהה לסיסמה החדשה.", field: "confirm" };
  const r = await (await requestIdentity()).account.changePassword(current, next);
  if (r === "ok") redirect(s.mustChangePassword ? "/coach" : `${base(s)}?password=changed#password`);
  if (r === "wrong" || r === "throttled_or_invalid") return { error: reauthError[r], field: "current" };
  if (r === "same") return { error: "הסיסמה החדשה זהה לנוכחית. כדאי לבחור סיסמה אחרת.", field: "password" };
  if (r === "weak") return { error: PASSWORD_RULE_MESSAGE, field: "password" };
  redirect("/login");
}

export async function signOutOthers(): Promise<void> {
  const s = await accountSession();
  await (await requestIdentity()).account.signOutOthers();
  revalidatePath(base(s));
  redirect(`${base(s)}?devices=signedout#devices`);
}

export async function beginFactor(_: EnrolState, form: FormData): Promise<EnrolState> {
  const s = await accountSession();
  if (!factorAllowed(s)) return { error: "אימות דו-שלבי זמין לחשבון בעלת העסק." };
  const { account } = await requestIdentity();
  const state = await account.factorState();
  // Replacing the owner's authenticator needs a fresh code from the current one; a trainee replaces by removing.
  const r = await account.beginFactor(str(form, "current"), state.enrolled, s.role === "coach" ? s.caps.step_up : false);
  if ("error" in r) {
    if (r.error === "step_up") return { error: s.role === "coach" ? "כדי להחליף אפליקציה צריך קודם לאמת קוד מהאפליקציה הנוכחית (בחלק \"אימות לפעולות רגישות\")." : "כדי לחבר אפליקציה אחרת, קודם מנתקים את הנוכחית." };
    if (r.error === "signed_out") redirect("/login");
    return { error: reauthError[r.error as keyof typeof reauthError] ?? "לא ניתן להתחיל כרגע. אפשר לנסות שוב.", field: "current" };
  }
  return { seed: r.seed, uri: r.uri };
}

export async function confirmFactor(_: FormState, form: FormData): Promise<FormState> {
  const s = await accountSession();
  if (!factorAllowed(s)) return { error: "אימות דו-שלבי זמין לחשבון בעלת העסק.", field: "otp" };
  const ok = await (await requestIdentity()).account.confirmFactor(str(form, "otp").trim());
  if (!ok) return { error: "הקוד לא אומת. כדאי לוודא שהשעה בטלפון מכוונת אוטומטית, להמתין לקוד הבא ולנסות שוב.", field: "otp" };
  redirect(`${base(s)}?factor=enrolled#factor`);
}

export async function cancelFactor(): Promise<void> {
  const s = await accountSession();
  await (await requestIdentity()).account.cancelFactor();
  redirect(`${base(s)}#factor`);
}

export async function removeFactor(_: FormState, form: FormData): Promise<FormState> {
  const s = await accountSession();
  if (s.role !== "trainee") return { error: "ניתוק אפליקציית האימות של בעלת העסק נעשה דרך הצוות הטכני." };
  const r = await (await requestIdentity()).account.removeFactor(str(form, "current"));
  if (r === "wrong" || r === "throttled_or_invalid") return { error: reauthError[r], field: "current" };
  if (r === "signed_out") redirect("/login");
  if (r !== "ok") return { error: "לא ניתן לנתק כרגע. אפשר לנסות שוב.", field: "form" };
  redirect(`${base(s)}?factor=removed#quick`);
}

export async function requestEmailChange(_: FormState, form: FormData): Promise<FormState> {
  await accountSession();
  const r = await (await requestIdentity()).account.requestEmailChange(str(form, "current"), str(form, "email"));
  if (r === "invalid") return { error: "נא להזין כתובת אימייל תקינה.", field: "email" };
  if (r === "same") return { error: "זו כבר הכתובת של החשבון.", field: "email" };
  if (r === "wrong" || r === "throttled_or_invalid") return { error: reauthError[r], field: "current" };
  if (r === "signed_out") redirect("/login");
  if (r === "sent_unverified") return { error: "לא הצלחנו לשלוח אימייל אישור כרגע, ולכן הכתובת לא שונתה. אפשר לנסות שוב מאוחר יותר.", field: "form" };
  return { ok: "שלחנו קישור אישור לכתובת החדשה (בתוקף ל-30 דקות). הכתובת תשתנה רק אחרי האישור." };
}

export async function saveName(_: FormState, form: FormData): Promise<FormState> {
  const s = await accountSession();
  const name = str(form, "name").trim().replace(/\s+/g, " ");
  if (name.length < 2) return { error: "נא להזין שם (לפחות 2 תווים).", field: "name" };
  if (name.length > 120) return { error: "השם ארוך מדי.", field: "name" };
  const { error } = await (await requestDb()).rpc("set_display_name_v1", { p_name: name });
  if (error) return { error: error.message === "rate_limited" ? "יותר מדי שינויים בזמן קצר. אפשר לנסות שוב בעוד דקה." : "השם לא נשמר. אפשר לנסות שוב.", field: "name" };
  revalidatePath(s.role === "coach" ? "/coach" : "/app", "layout");
  return { ok: "השם נשמר." };
}

/** Trainee contact details live in the onboarding record Or reads; saved through the same validated function. */
export async function saveContact(_: FormState, form: FormData): Promise<FormState> {
  const s = await accountSession();
  if (s.role !== "trainee" || !s.relationshipId) return { error: "אין פרטי קשר לעדכון בחשבון הזה.", field: "form" };
  const phone = cleanPhone(str(form, "phone")), city = str(form, "city").trim();
  if (!validPhone(phone)) return { error: "נא להזין מספר טלפון תקין, למשל 050-1234567.", field: "phone" };
  if (city.length < 1 || city.length > 200) return { error: "נא להזין עיר מגורים.", field: "city" };
  const db = await requestDb();
  const { data: ob } = await db.from("onboarding").select("revision").eq("relationship_id", s.relationshipId).maybeSingle();
  if (!ob) return { error: "פרטי הקשר נשמרים בשאלון ההיכרות. אפשר להשלים אותו קודם.", field: "form" };
  const { error } = await db.rpc("save_onboarding_v1", { p_relationship_id: s.relationshipId, p_expected_revision: Number(ob.revision), p_patch: { phone, city } as never, p_complete: false });
  if (error) return { error: error.message === "stale_onboarding_revision" ? "הפרטים עודכנו ממקום אחר. כדאי לרענן את העמוד." : "הפרטים לא נשמרו. כדאי לבדוק את השדות ולנסות שוב.", field: "form" };
  revalidatePath("/app/account");
  return { ok: "פרטי הקשר נשמרו." };
}

// ---- quick sign-in with the device's fingerprint, face or lock ------------------------------------------------
export async function beginQuick(password: string): Promise<FormState & { options?: PublicKeyCredentialCreationOptionsJSON }> {
  await accountSession();
  const r = await (await requestIdentity()).quick.begin(String(password));
  if (r.options) return { options: r.options };
  if (r.error === "signed_out") redirect("/login");
  if (r.error === "unavailable") return { error: "אי אפשר להפעיל כניסה מהירה כרגע.", field: "form" };
  return { error: reauthError[r.error as keyof typeof reauthError] ?? "אי אפשר להפעיל כניסה מהירה כרגע.", field: "current" };
}

export async function addQuick(response: RegistrationResponseJSON): Promise<FormState> {
  await accountSession();
  return await (await requestIdentity()).quick.add(response) ? { ok: "הכניסה המהירה הופעלה. בפעם הבאה אפשר להיכנס בלי סיסמה." }
    : { error: "החיבור לא אושר. אפשר לנסות שוב, או להמשיך להיכנס עם הסיסמה.", field: "form" };
}

export async function removeQuick(): Promise<void> {
  const s = await accountSession();
  await (await requestIdentity()).quick.remove();
  revalidatePath(base(s));
  redirect(`${base(s)}#quick`);
}
