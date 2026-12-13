"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { MAX_PASSWORD_LENGTH, PASSWORD_RULE_MESSAGE, isValidPassword } from "@/lib/auth/password-policy";
import { requestDb } from "@/lib/db/server";
import { requestIdentity } from "@/server/auth";

export type AuthState = { error?: string; sent?: boolean; email?: string };

const credentials = z.object({ email: z.string().trim().email(), password: z.string().min(1) });

export async function signOutAction() {
  const storeDb = await requestDb();
  await storeDb.auth.signOut();
  redirect("/login");
}

export async function signIn(_: AuthState, form: FormData): Promise<AuthState> {
  const parsed = credentials.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "נא להזין אימייל וסיסמה.", email: String(form.get("email") ?? "") };
  const storeDb = await requestDb();
  const { error } = await storeDb.auth.signInWithPassword(parsed.data);
  // Same message for unknown email and wrong password (no account enumeration).
  if (error) return { error: "האימייל או הסיסמה אינם נכונים. אפשר לנסות שוב או לאפס סיסמה.", email: parsed.data.email };
  const { data: user } = await storeDb.auth.getUser();
  // Temporary (operator-issued) password: straight to the coach area, which asks for a new password first.
  if (user.user?.must_change_password) redirect("/coach");
  const next = String(form.get("next") ?? "");
  if (/^\/(app|coach|onboarding|join)([/?#]|$)/.test(next) && !next.includes("\\")) redirect(next);
  const { data: profile } = await storeDb.from("profiles").select("role").eq("id", user.user!.id).maybeSingle();
  redirect(profile?.role === "coach" ? "/coach" : "/app");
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
  const { error } = await auth.updateUser({ password: p.data });
  if (error) return { error: "הקישור פג או כבר נוצל, ולכן הסיסמה לא נשמרה. אפשר לבקש קישור חדש בעמוד \"שכחתי סיסמה\".", field: "form" };
  redirect(kind === "activation" ? "/login?activated=1" : "/login?reset=done");
}
