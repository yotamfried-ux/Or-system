"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  consumePasswordResetToken,
  createPasswordResetToken,
  createSession,
  findUserByEmail,
  findValidPasswordResetToken,
  getProfileRole,
  updateUserPassword,
} from "@/lib/auth/db";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import {
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signSessionCookie,
} from "@/lib/auth/session";

export type AuthState = { error?: string; sent?: boolean; email?: string };

const credentials = z.object({ email: z.string().trim().email(), password: z.string().min(1) });

// Valid `<16-byte hex>:<64-byte hex>` dummy hash so scrypt still executes when no user matches.
const DUMMY_PASSWORD_HASH =
  "00000000000000000000000000000000:00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000";

export async function signIn(_: AuthState, form: FormData): Promise<AuthState> {
  const parsed = credentials.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "נא להזין אימייל וסיסמה.", email: String(form.get("email") ?? "") };
  const user = await findUserByEmail(parsed.data.email);
  const passwordOk = await verifyPassword(parsed.data.password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
  const isDeleted = user?.deletedAt != null;
  const isBanned = user?.bannedUntil != null && user.bannedUntil.getTime() > Date.now();
  // Same message for unknown email, wrong password, deleted, or banned user (no account enumeration).
  if (!user || !passwordOk || isDeleted || isBanned) {
    return { error: "האימייל או הסיסמה אינם נכונים. אפשר לנסות שוב או לאפס סיסמה.", email: parsed.data.email };
  }
  const session = await createSession(user.id);
  const cookieStore = await cookies();
  cookieStore.set(
    SESSION_COOKIE_NAME,
    signSessionCookie(session.id, session.expiresAt),
    sessionCookieOptions(session.expiresAt),
  );
  const next = String(form.get("next") ?? "");
  if (next.startsWith("/") && !next.startsWith("//") && next !== "/") redirect(next);
  const role = await getProfileRole(user.id);
  redirect(role === "coach" ? "/coach" : "/app");
}

export async function requestReset(_: AuthState, form: FormData): Promise<AuthState> {
  const email = z.string().trim().email().safeParse(form.get("email"));
  if (!email.success) return { error: "נא להזין כתובת אימייל תקינה." };
  const user = await findUserByEmail(email.data);
  if (user && user.deletedAt == null) {
    const token = await createPasswordResetToken(user.id);
    const origin = process.env.NEXT_PUBLIC_APP_URL ?? "http://127.0.0.1:3000";
    const url = `${origin}/reset/update?token=${token}`;
    console.log(`[password-reset] ${url}`);
  }
  // Neutral confirmation whether or not the address exists.
  return { sent: true, email: email.data };
}

const password = z.string().min(10, "הסיסמה צריכה לכלול לפחות 10 תווים.");

export async function updatePassword(_: AuthState, form: FormData): Promise<AuthState> {
  const p = password.safeParse(form.get("password"));
  if (!p.success) return { error: p.error.issues[0].message };
  if (form.get("password") !== form.get("confirm")) return { error: "הסיסמאות אינן זהות." };
  const rawToken = form.get("token");
  const token = typeof rawToken === "string" ? rawToken.trim() : "";
  const resetToken = token ? await findValidPasswordResetToken(token) : null;
  if (!resetToken) return { error: "הקישור לאיפוס פג או כבר נוצל. אפשר לבקש קישור חדש." };
  const hash = await hashPassword(p.data);
  await updateUserPassword(resetToken.userId, hash);
  await consumePasswordResetToken(resetToken.id);
  redirect("/login?reset=done");
}
