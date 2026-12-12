"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requestDb } from "@/lib/db/server";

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
  const next = String(form.get("next") ?? "");
  if (/^\/(app|coach|onboarding|join)([/?#]|$)/.test(next) && !next.includes("\\")) redirect(next);
  const { data: user } = await storeDb.auth.getUser();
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

const password = z.string().min(10, "הסיסמה צריכה לכלול לפחות 10 תווים.");

export async function updatePassword(_: AuthState, form: FormData): Promise<AuthState> {
  const p = password.safeParse(form.get("password"));
  if (!p.success) return { error: p.error.issues[0].message };
  if (form.get("password") !== form.get("confirm")) return { error: "הסיסמאות אינן זהות." };
  const storeDb = await requestDb();
  const { error } = await storeDb.auth.updateUser({ password: p.data });
  if (error) return { error: "הקישור לאיפוס פג או כבר נוצל. אפשר לבקש קישור חדש." };
  redirect("/login?reset=done");
}
