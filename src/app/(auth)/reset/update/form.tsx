"use client";
import { useActionState } from "react";
import { updatePassword, type AuthState } from "../../actions";

export function UpdateForm({ token }: { token?: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(updatePassword, {});
  return (
    <form action={action} className="stack" noValidate>
      <input type="hidden" name="token" value={token ?? ""} />
      <div className="field">
        <label htmlFor="password">סיסמה חדשה</label>
        <input id="password" name="password" type="password" className="input ltr" autoComplete="new-password" minLength={10} required aria-describedby="pw-hint" />
        <p id="pw-hint" className="hint">לפחות 10 תווים.</p>
      </div>
      <div className="field">
        <label htmlFor="confirm">אימות הסיסמה</label>
        <input id="confirm" name="confirm" type="password" className="input ltr" autoComplete="new-password" required />
      </div>
      {state.error && <p className="field error" role="alert">{state.error}</p>}
      <button className="btn btn--primary btn--block" type="submit" disabled={pending}>{pending ? "שומרת…" : "שמירת סיסמה"}</button>
    </form>
  );
}
