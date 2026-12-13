"use client";
import { useActionState } from "react";
import { resendVerification, type ResendState } from "../../actions";
import { Icon } from "@/components/ui/icons";

export function ResendForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState<ResendState, FormData>(resendVerification, {});
  if (state.done) return <p className="banner banner--ok" role="status"><Icon name="check" size={18} />אם יש הרשמה שממתינה לכתובת הזאת, נשלח אליה קישור חדש. הקישורים הקודמים בוטלו.</p>;
  return (
    <details className="auth-more" open={!email || undefined}>
      <summary>לא הגיע אימייל? שליחה מחדש</summary>
      <form action={action} className="stack" noValidate>
        <div className="field">
          <label htmlFor="rs-email">כתובת האימייל שאיתה נרשמת</label>
          <input id="rs-email" name="email" type="email" className="input ltr" autoComplete="email" required defaultValue={email}
            aria-invalid={state.error ? true : undefined} aria-describedby={state.error ? "rs-e" : undefined} />
          {state.error && <p id="rs-e" className="error" role="alert"><Icon name="alert" size={16} />{state.error}</p>}
        </div>
        <button className="btn btn--quiet btn--block" type="submit" disabled={pending} aria-busy={pending}>{pending ? "שולחים…" : "שליחת קישור חדש"}</button>
      </form>
    </details>
  );
}
