"use client";
import Link from "next/link";
import { useActionState } from "react";
import { signInCode, type AuthState } from "../../actions";
import { Icon } from "@/components/ui/icons";

export function CodeForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(signInCode, {});
  return (
    <form action={action} className="stack" noValidate>
      <input type="hidden" name="next" value={next} />
      <div className="field">
        <label htmlFor="otp">קוד בן 6 ספרות</label>
        <input id="otp" name="otp" className="input ltr auth-otp" dir="ltr" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required autoFocus
          aria-invalid={state.error ? true : undefined} aria-describedby={state.error ? "otp-e" : "otp-h"} />
        <p id="otp-h" className="hint">הקוד מתחלף כל 30 שניות. הזמן לשלב הזה: 5 דקות.</p>
        {state.error && <p id="otp-e" className="error" role="alert"><Icon name="alert" size={16} />{state.error}</p>}
      </div>
      <button className="btn btn--primary btn--block auth-submit" type="submit" disabled={pending} aria-busy={pending}>
        {pending ? <><span className="auth-spin" aria-hidden="true" />בודקים…</> : "כניסה"}
      </button>
      <p className="meta">אין גישה לטלפון? <Link href="/login">חזרה לכניסה</Link> וכתבו לאור.</p>
    </form>
  );
}
