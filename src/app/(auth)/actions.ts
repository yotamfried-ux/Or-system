"use server";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { z } from "zod";
import { MAX_PASSWORD_LENGTH, PASSWORD_RULE_MESSAGE, isValidPassword } from "@/lib/auth/password-policy";
import { requestDb } from "@/lib/db/server";
import { requestIdentity, type Area } from "@/server/auth";
import { registrationGate } from "@/server/registration";
import { FIRST_PASSWORD_PATH, getAnySession, loginPath } from "@/lib/session";
import { safeNext } from "@/lib/auth/next";

export type AuthState = { error?: string; sent?: boolean; email?: string };

const credentials = z.object({ email: z.string().trim().email(), password: z.string().min(1) });

export async function signOutAction() {
  const { auth } = await requestIdentity();
  const role = (await auth.getUser()).data.user?.role;
  await auth.signOut();
  redirect(role ? await loginPath(role) : "/login");
}

export async function signIn(_: AuthState, form: FormData): Promise<AuthState> {
  const parsed = credentials.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "נא להזין כתובת אימייל וסיסמה.", email: String(form.get("email") ?? "") };
  const identity = await requestIdentity();
  const result = await identity.auth.signInWithPassword(parsed.data);
  if (result.error?.message === "temporary_expired")
    return { error: "הסיסמה הזמנית פגה. כדי לקבל סיסמה חדשה, כתבו לצוות הטכני או לאור.", email: parsed.data.email };
  // Same message for unknown email and wrong password (no account enumeration).
  if (result.error) return { error: "האימייל או הסיסמה אינם נכונים. אפשר לנסות שוב או לאפס סיסמה.", email: parsed.data.email };
  const next = String(form.get("next") ?? "");
  if (result.factor) redirect(next ? `/login/code?next=${encodeURIComponent(next)}` : "/login/code");
  return routeSignedIn(next, result.role!);
}

/** Destination after sign-in, from the database role (never from the submitted form). */
async function routeSignedIn(next: string, role: Area): Promise<never> {
  const s = await getAnySession(role);
  if (!s) redirect("/login");
  // Temporary (operator-issued) password: the coach account page asks for a new password first.
  if (s.mustChangePassword) redirect(FIRST_PASSWORD_PATH);
  redirect(safeNext(next, s.role));
}

export async function quickOptions() {
  return (await requestIdentity()).quick.challenge();
}

export async function quickSignIn(response: AuthenticationResponseJSON, next: string): Promise<AuthState> {
  const session = await (await requestIdentity()).quick.signIn(response);
  if (!session) return { error: "הכניסה המהירה לא אושרה. אפשר להיכנס עם הסיסמה." };
  return routeSignedIn(String(next ?? ""), session.role);
}

export async function signInCode(_: AuthState, form: FormData): Promise<AuthState> {
  const { auth } = await requestIdentity();
  const r = await auth.completeFactorLogin(String(form.get("otp") ?? "").trim());
  const next = String(form.get("next") ?? "");
  if (r === "expired") redirect("/login?code=expired&area=trainee" + (next ? `&next=${encodeURIComponent(next)}` : ""));
  if (r === "throttled") return { error: "יותר מדי ניסיונות. אפשר לנסות שוב בעוד כמה דקות." };
  if (r === "wrong") return { error: "הקוד לא אומת. כדאי להמתין לקוד הבא באפליקציה ולנסות שוב." };
  return routeSignedIn(next, "trainee");
}

// ---- self-service registration ------------------------------------------------------------------------------
export type RegisterState = { errors?: Partial<Record<"name" | "email" | "password" | "confirm" | "privacy" | "form", string>>; values?: { name: string; email: string } };

const registration = z.object({
  name: z.string().trim().min(2, "נא להזין שם מלא (לפחות 2 תווים).").max(120, "השם ארוך מדי."),
  email: z.string().trim().toLowerCase().max(254, "הכתובת ארוכה מדי.").email("נא להזין כתובת אימייל תקינה, למשל name@example.com."),
  password: z.string().max(MAX_PASSWORD_LENGTH, "הסיסמה ארוכה מדי.").refine(isValidPassword, PASSWORD_RULE_MESSAGE),
});

export async function register(_: RegisterState, form: FormData): Promise<RegisterState> {
  const values = { name: String(form.get("name") ?? ""), email: String(form.get("email") ?? "") };
  // Bots fill every field; people never see this one.
  if (String(form.get("website") ?? "")) redirect("/register/check");
  const gate = await registrationGate();
  if (!gate.open || !gate.noticeId) return { errors: { form: "ההרשמה העצמית עדיין לא פתוחה. אפשר לפנות לאור בוואטסאפ." }, values };
  const parsed = registration.safeParse({ name: form.get("name"), email: form.get("email"), password: form.get("password") });
  const errors: RegisterState["errors"] = {};
  if (!parsed.success) for (const issue of parsed.error.issues) errors[issue.path[0] as "name"] ??= issue.message;
  if (form.get("password") !== form.get("confirm")) errors.confirm = "האימות אינו זהה לסיסמה. כדאי להקליד שוב את שתיהן.";
  if (form.get("privacy") !== "on") errors.privacy = "כדי לפתוח חשבון צריך לאשר את מדיניות הפרטיות.";
  if (Object.keys(errors).length || !parsed.success) return { errors, values };
  const { registration: reg } = await requestIdentity();
  const result = await reg.register({ ...parsed.data, notice: gate.noticeId });
  if (result === "unavailable") return { errors: { form: "ההרשמה העצמית לא זמינה כרגע. אפשר לנסות שוב מאוחר יותר או לפנות לאור." }, values };
  if (result === "delivery_failed") return { errors: { form: "לא הצלחנו לשלוח את אימייל האישור כרגע, ולכן החשבון עוד לא נפתח. אפשר לנסות שוב בעוד כמה דקות." }, values };
  // The address is shown on the next screen (to catch typos) without ever entering a URL or access log.
  (await cookies()).set("or_reg_to", parsed.data.email, { path: "/register", httpOnly: true, sameSite: "lax", maxAge: 1800, secure: process.env.NODE_ENV === "production" });
  redirect("/register/check");
}

export type ResendState = { done?: boolean; error?: string };

export async function resendVerification(_: ResendState, form: FormData): Promise<ResendState> {
  const email = z.string().trim().toLowerCase().email().max(254).safeParse(form.get("email"));
  if (!email.success) return { error: "נא להזין את כתובת האימייל שאיתה נרשמת." };
  const gate = await registrationGate();
  if (!gate.open) return { error: "ההרשמה העצמית לא זמינה כרגע." };
  const { registration: reg } = await requestIdentity();
  const r = await reg.resendRegistration(email.data);
  if (r === "delivery_failed") return { error: "לא הצלחנו לשלוח את האימייל כרגע. אפשר לנסות שוב בעוד כמה דקות." };
  return { done: true };
}

export async function requestReset(_: AuthState, form: FormData): Promise<AuthState> {
  const email = z.string().trim().email().safeParse(form.get("email"));
  if (!email.success) return { error: "נא להזין כתובת אימייל תקינה." };
  const storeDb = await requestDb();
  await storeDb.auth.resetPasswordForEmail(email.data);
  // Neutral confirmation whether or not the address exists.
  return { sent: true, email: email.data };
}

const password = z.string().max(MAX_PASSWORD_LENGTH, "הסיסמה ארוכה מדי.").refine(isValidPassword, PASSWORD_RULE_MESSAGE);

export type PasswordState = { error?: string; field?: "password" | "confirm" | "current" | "form"; done?: boolean };

export async function updatePassword(_: PasswordState, form: FormData): Promise<PasswordState> {
  const p = password.safeParse(form.get("password"));
  if (!p.success) return { error: p.error.issues[0].message, field: "password" };
  if (form.get("password") !== form.get("confirm")) return { error: "האימות אינו זהה לסיסמה. כדאי להקליד שוב את שתיהן.", field: "confirm" };
  const { auth } = await requestIdentity();
  const kind = await auth.recoveryKind();
  const { error, session } = await auth.updateUser({ password: p.data });
  if (error) return { error: "הקישור פג או כבר נוצל, ולכן הסיסמה לא נשמרה. אפשר לבקש קישור חדש בעמוד \"שכחתי סיסמה\".", field: "form" };
  if (!session) redirect(kind === "activation" ? "/login?activated=1" : "/login?reset=done");
  if (session.factor) redirect("/login/code");
  return routeSignedIn(kind === "activation" ? "/onboarding?welcome=1" : "", session.role);
}
