"use client";
import { useId, useState } from "react";
import { hasLettersAndNumbers, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/auth/password-policy";
import { Icon } from "@/components/ui/icons";

export const MIN_PASSWORD = MIN_PASSWORD_LENGTH;

/** Password input with a show/hide toggle. Accessible name comes from the visible label. */
export function PasswordField({ id: fixedId, name, label, autoComplete, hint, error, value, onChange, required = true }: {
  id?: string; name: string; label: string; autoComplete: "current-password" | "new-password"; hint?: React.ReactNode; error?: string;
  value?: string; onChange?: (v: string) => void; required?: boolean;
}) {
  const auto = useId();
  const id = fixedId ?? auto;
  const [shown, setShown] = useState(false);
  const described = [hint ? `${id}-h` : "", error ? `${id}-e` : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="pw">
        <input id={id} name={name} type={shown ? "text" : "password"} className="input ltr" autoComplete={autoComplete}
          required={required} maxLength={MAX_PASSWORD_LENGTH} spellCheck={false} autoCapitalize="none"
          value={value} onChange={onChange ? (e) => onChange(e.target.value) : undefined}
          aria-invalid={error ? true : undefined} aria-describedby={described} />
        <button type="button" className="pw__toggle" onClick={() => setShown((v) => !v)} aria-pressed={shown}
          aria-label={shown ? "הסתרת התווים" : "הצגת התווים"} aria-controls={id}>
          <Icon name={shown ? "lock" : "eye"} size={18} />
        </button>
      </div>
      {hint && <div id={`${id}-h`} className="hint">{hint}</div>}
      {error && <p id={`${id}-e`} className="error" role="alert"><Icon name="alert" size={16} />{error}</p>}
    </div>
  );
}

/** Live requirement checklist for a new password + its confirmation. */
export function PasswordRules({ password, confirm }: { password: string; confirm: string }) {
  const rules: [boolean, string][] = [
    [password.length >= MIN_PASSWORD_LENGTH, `לפחות ${MIN_PASSWORD_LENGTH} תווים`],
    [hasLettersAndNumbers(password), "כוללת אותיות ומספרים"],
    [!!confirm && password === confirm, "האימות זהה לסיסמה"],
  ];
  return (
    <ul className="pw-rules" aria-label="דרישות הסיסמה">
      {rules.map(([ok, text]) => (
        <li key={text} data-ok={ok || undefined}>
          <span className="pw-rules__mark" aria-hidden="true">{ok ? <Icon name="check" size={14} /> : null}</span>
          {text}<span className="sr-only">{ok ? " (מתקיים)" : " (עדיין לא)"}</span>
        </li>
      ))}
    </ul>
  );
}

/** New password + confirmation pair with live feedback. */
export function NewPasswordPair({ label = "סיסמה חדשה", errors, idPrefix = "" }: { label?: string; errors?: { password?: string; confirm?: string }; idPrefix?: string }) {
  const [pw, setPw] = useState("");
  const [cf, setCf] = useState("");
  return (
    <>
      <PasswordField id={`${idPrefix}password`} name="password" label={label} autoComplete="new-password" value={pw} onChange={setPw} error={errors?.password}
        hint="לפחות 8 תווים, עם אותיות ומספרים." />
      <PasswordField id={`${idPrefix}confirm`} name="confirm" label="אימות הסיסמה" autoComplete="new-password" value={cf} onChange={setCf} error={errors?.confirm} />
      <PasswordRules password={pw} confirm={cf} />
    </>
  );
}
