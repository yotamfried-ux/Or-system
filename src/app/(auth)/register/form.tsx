"use client";
import Link from "next/link";
import { useActionState } from "react";
import { register, type RegisterState } from "../actions";
import { Icon } from "@/components/ui/icons";
import { NewPasswordPair } from "@/components/auth/password-field";

export function RegisterForm() {
  const [state, action, pending] = useActionState<RegisterState, FormData>(register, {});
  const e = state.errors ?? {};
  const desc = (id: string, err?: string, hint?: string) => [err ? `${id}-e` : "", hint ?? ""].filter(Boolean).join(" ") || undefined;
  return (
    <form action={action} className="stack" noValidate>
      {e.form && <p className="banner banner--urgent auth-error" role="alert"><Icon name="alert" size={18} />{e.form}</p>}
      <div className="field">
        <label htmlFor="rg-name">שם מלא</label>
        <input id="rg-name" name="name" className="input" autoComplete="name" required maxLength={120} defaultValue={state.values?.name}
          aria-invalid={e.name ? true : undefined} aria-describedby={desc("rg-name", e.name)} />
        {e.name && <p id="rg-name-e" className="error" role="alert"><Icon name="alert" size={16} />{e.name}</p>}
      </div>
      <div className="field">
        <label htmlFor="rg-email">כתובת אימייל</label>
        <input id="rg-email" name="email" type="email" className="input ltr" autoComplete="email" inputMode="email" required maxLength={254} spellCheck={false} autoCapitalize="none"
          defaultValue={state.values?.email} aria-invalid={e.email ? true : undefined} aria-describedby={desc("rg-email", e.email, "rg-email-h")} />
        <p id="rg-email-h" className="hint">נשלח אליה קישור לאישור. החשבון נפתח רק אחרי האישור.</p>
        {e.email && <p id="rg-email-e" className="error" role="alert"><Icon name="alert" size={16} />{e.email}</p>}
      </div>
      <NewPasswordPair label="סיסמה" idPrefix="rg-" errors={{ password: e.password, confirm: e.confirm }} />
      {/* Not shown to people; bots that fill it are dropped without an error. */}
      <div className="auth-trap" aria-hidden="true"><label htmlFor="rg-website">אתר</label><input id="rg-website" name="website" tabIndex={-1} autoComplete="off" /></div>
      <div className="field">
        <label className="auth-check" htmlFor="rg-privacy">
          <input id="rg-privacy" name="privacy" type="checkbox" required aria-invalid={e.privacy ? true : undefined} aria-describedby={e.privacy ? "rg-privacy-e" : undefined} />
          <span>קראתי את <Link href="/privacy" target="_blank">מדיניות הפרטיות</Link> ואני מאשר/ת את השימוש בפרטים לצורך פתיחת החשבון וניהולו.</span>
        </label>
        {e.privacy && <p id="rg-privacy-e" className="error" role="alert"><Icon name="alert" size={16} />{e.privacy}</p>}
      </div>
      <button className="btn btn--primary btn--block auth-submit" type="submit" disabled={pending} aria-busy={pending}>
        {pending ? <><span className="auth-spin" aria-hidden="true" />פותחים חשבון…</> : "יצירת חשבון"}
      </button>
      <p className="meta">פתיחת חשבון אינה רכישת שירות ואינה כרוכה בתשלום. המסלול נקבע אחר כך מול אור.</p>
    </form>
  );
}
