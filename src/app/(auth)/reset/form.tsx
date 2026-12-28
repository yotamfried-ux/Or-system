"use client";
import Link from "next/link";
import { useActionState } from "react";
import { requestReset, type AuthState } from "../actions";
import { Icon } from "@/components/ui/icons";
import { PrefillEmail } from "@/components/auth/prefill-email";

export function ResetForm({ delivery }: { delivery: boolean }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(requestReset, {});
  if (state.sent) return (
    <div className="stack">
      <div className="banner banner--ok" role="status"><Icon name="check" size={18} />
        <div className="stack-sm">
          <b>אם יש חשבון עם הכתובת <bdi className="ltr">{state.email}</bdi>, נשלח אליה קישור.</b>
          <span>{delivery ? "כדאי לבדוק גם בתיקיית הספאם. לא הגיע תוך כמה דקות? אפשר לבקש שוב, או לכתוב לאור." : "שליחת קישורים באימייל עדיין לא פעילה. כדי לקבל קישור חדש, כתבו לאור בוואטסאפ והיא תשלח אותו באופן פרטי."}</span>
        </div>
      </div>
      <p className="auth__help"><Link href="/login">חזרה לכניסה</Link></p>
    </div>
  );
  return (
    <form action={action} className="stack" noValidate>
      <PrefillEmail target="email" />
      <div className="field">
        <label htmlFor="email">אימייל</label>
        <input id="email" name="email" type="email" className="input ltr" autoComplete="email" required aria-invalid={state.error ? true : undefined} aria-describedby={state.error ? "reset-error" : undefined} />
        {state.error && <p id="reset-error" className="error" role="alert"><Icon name="alert" size={16} />{state.error}</p>}
      </div>
      <button className="btn btn--primary btn--block auth-submit" type="submit" disabled={pending} aria-busy={pending}>{pending ? "שולחת…" : "שליחת קישור"}</button>
      <p className="auth__help"><Link href="/login">חזרה לכניסה</Link></p>
    </form>
  );
}
