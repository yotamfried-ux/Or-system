"use client";
import { useActionState } from "react";
import { signIn, type AuthState } from "../actions";
import { Icon } from "@/components/ui/icons";
import { PasswordField } from "@/components/auth/password-field";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(signIn, {});
  return (
    <form action={action} className="stack" noValidate>
      <input type="hidden" name="next" value={next} />
      <div className="field">
        <label htmlFor="email">אימייל</label>
        <input id="email" name="email" type="email" className="input ltr" autoComplete="email" required defaultValue={state.email} aria-invalid={state.error ? true : undefined} aria-describedby={state.error ? "login-error" : undefined} />
      </div>
      <PasswordField id="password" name="password" label="סיסמה" autoComplete="current-password" />
      {state.error && <p id="login-error" className="field error" role="alert"><Icon name="alert" size={18} />{state.error}</p>}
      <button className="btn btn--primary btn--block auth-submit" type="submit" disabled={pending} aria-busy={pending}>{pending ? "נכנסת…" : "כניסה"}</button>
    </form>
  );
}
