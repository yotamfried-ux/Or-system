"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";

export type AuthState = { error?: string; sent?: boolean; email?: string };

const credentials = z.object({ email: z.string().trim().email(), password: z.string().min(1) });

export async function signIn(_: AuthState, form: FormData): Promise<AuthState> {
  const parsed = credentials.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "נא להזין אימייל וסיסמה.", email: String(form.get("email") ?? "") };
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  // Same message for unknown email and wrong password (no account enumeration).
  if (error) return { error: "האימייל או הסיסמה אינם נכונים. אפשר לנסות שוב או לאפס סיסמה.", email: parsed.data.email };
  const next = String(form.get("next") ?? "");
  if (next.startsWith("/") && !next.startsWith("//") && next !== "/") redirect(next);
  const { data: user } = await supabase.auth.getUser();
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.user!.id).maybeSingle();
  redirect(profile?.role === "coach" ? "/coach" : "/app");
}

export async function requestReset(_: AuthState, form: FormData): Promise<AuthState> {
  const email = z.string().trim().email().safeParse(form.get("email"));
  if (!email.success) return { error: "נא להזין כתובת אימייל תקינה." };
  const supabase = await supabaseServer();
  const origin = process.env.NEXT_PUBLIC_APP_URL ?? "http://127.0.0.1:3000";
  await supabase.auth.resetPasswordForEmail(email.data, { redirectTo: `${origin}/auth/callback?next=/reset/update` });
  // Neutral confirmation whether or not the address exists.
  return { sent: true, email: email.data };
}

const password = z.string().min(10, "הסיסמה צריכה לכלול לפחות 10 תווים.");

export async function updatePassword(_: AuthState, form: FormData): Promise<AuthState> {
  const p = password.safeParse(form.get("password"));
  if (!p.success) return { error: p.error.issues[0].message };
  if (form.get("password") !== form.get("confirm")) return { error: "הסיסמאות אינן זהות." };
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.updateUser({ password: p.data });
  if (error) return { error: "הקישור לאיפוס פג או כבר נוצל. אפשר לבקש קישור חדש." };
  redirect("/login?reset=done");
}
