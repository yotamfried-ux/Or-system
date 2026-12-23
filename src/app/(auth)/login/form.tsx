"use client";
import Link from "next/link";
import { useActionState } from "react";
import { signIn, type AuthState } from "../actions";
import { Icon } from "@/components/ui/icons";
import { PasswordField } from "@/components/auth/password-field";
import { PrefillEmail } from "@/components/auth/prefill-email";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(signIn, {});
  return (
    <form action={action} className="stack" noValidate>
      <PrefillEmail target="email" />
      <input type="hidden" name="next" value={next} />
      <div className="field">
        <label htmlFor="email">כתובת אימייל</label>
        <input id="email" name="email" type="email" className="input ltr" autoComplete="email" inputMode="email" required spellCheck={false} autoCapitalize="none"
          defaultValue={state.email} aria-invalid={state.error ? true : undefined} aria-describedby={state.error ? "login-error" : undefined} />
      </div>
      <div className="auth-pw">
        <PasswordField id="password" name="password" label="סיסמה" autoComplete="current-password" />
        <Link className="auth-forgot" href="/reset">שכחתי סיסמה</Link>
      </div>
      {state.error && <p id="login-error" className="banner banner--urgent auth-error" role="alert"><Icon name="alert" size={18} />{state.error}</p>}
      <button className="btn btn--primary btn--block auth-submit" type="submit" disabled={pending} aria-busy={pending}>
        {pending ? <><span className="auth-spin" aria-hidden="true" />נכנסים…</> : "כניסה"}
      </button>
    </form>
  );
}
