"use client";
import Link from "next/link";
import { useActionState } from "react";
import { requestReset, type AuthState } from "../actions";

export function ResetForm() {
  const [state, action, pending] = useActionState<AuthState, FormData>(requestReset, {});
  if (state.sent) return (
    <div className="stack">
      <p className="banner banner--ok" role="status">אם הכתובת <bdi>{state.email}</bdi> קיימת במערכת, בקשת האיפוס תועבר לטיפול. בסביבת הסקירה אין שליחת דוא״ל.</p>
      <Link href="/login">חזרה לכניסה</Link>
    </div>
  );
  return (
    <form action={action} className="stack" noValidate>
      <div className="field">
        <label htmlFor="email">אימייל</label>
        <input id="email" name="email" type="email" className="input ltr" autoComplete="email" required aria-invalid={state.error ? true : undefined} aria-describedby={state.error ? "reset-error" : undefined} />
        {state.error && <p id="reset-error" className="error" role="alert">{state.error}</p>}
      </div>
      <button className="btn btn--primary btn--block" type="submit" disabled={pending}>{pending ? "שולחת…" : "שליחת קישור"}</button>
      <Link href="/login">חזרה לכניסה</Link>
    </form>
  );
}
