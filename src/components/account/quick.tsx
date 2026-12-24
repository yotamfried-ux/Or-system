"use client";
import { platformAuthenticatorIsAvailable, startRegistration } from "@simplewebauthn/browser";
import { useActionState, useEffect, useState } from "react";
import { PasswordField } from "@/components/auth/password-field";
import { Icon } from "@/components/ui/icons";
import { addQuick, beginQuick, removeQuick, type FormState } from "@/server/account-actions";

/** Optional: the phone's fingerprint or face instead of typing the password. Nothing changes for whoever skips it. */
export function QuickSignIn({ active }: { active: boolean }) {
  // Known only in the browser. Until then the section stands as it is, without a button that may not work.
  const [able, setAble] = useState<boolean | null>(null);
  useEffect(() => { platformAuthenticatorIsAvailable().then(setAble, () => setAble(false)); }, []);
  const [state, action, pending] = useActionState<FormState, FormData>(async (_, form) => {
    const begun = await beginQuick(String(form.get("current") ?? ""));
    if (!begun.options) return begun;
    try {
      return await addQuick(await startRegistration({ optionsJSON: begun.options }));
    } catch (e) {
      return (e as Error).name === "InvalidStateError" ? { error: "המכשיר הזה כבר מחובר לכניסה מהירה.", field: "form" }
        : { error: "החיבור לא הושלם. אפשר לנסות שוב, או להמשיך להיכנס עם הסיסמה.", field: "form" };
    }
  }, {});
  const on = active || !!state.ok;
  const form = (
    <form action={action} className="stack acct-form" noValidate>
      <PasswordField name="current" label="סיסמה נוכחית" autoComplete="current-password" error={state.field === "current" ? state.error : undefined} />
      {state.error && state.field !== "current" && <p className="banner banner--warn" role="alert"><Icon name="alert" size={18} />{state.error}</p>}
      <button className="btn btn--primary acct-submit" type="submit" disabled={pending} aria-busy={pending}><Icon name="fingerprint" />{pending ? "ממתינים לאישור במכשיר…" : "הפעלה במכשיר הזה"}</button>
    </form>
  );
  return (
    <div className="stack">
      {state.ok && <p className="banner banner--ok" role="status"><Icon name="check" size={18} />{state.ok}</p>}
      <p className="acct-state" data-on={on || undefined}><span aria-hidden="true" className="acct-state__dot" />{on ? "כניסה מהירה פעילה" : "נכנסים עם סיסמה"}</p>
      {on && <form action={removeQuick}><button className="btn btn--quiet" type="submit">ביטול הכניסה המהירה</button></form>}
      {on ? able && <details className="acct-more"><summary>הפעלה גם במכשיר הזה</summary>{form}</details>
        : able === false ? <p className="muted">במכשיר הזה אין טביעת אצבע או זיהוי פנים שהדפדפן יכול להשתמש בהם. אפשר להפעיל את הכניסה המהירה מהטלפון.</p>
        : able && form}
    </div>
  );
}

export function QuickSection({ active }: { active: boolean }) {
  return (
    <section id="quick" className="panel acct-sec" aria-labelledby="qk-t">
      <div className="acct-sec__head"><h2 id="qk-t">כניסה מהירה מהטלפון</h2><p>רשות. נכנסים עם טביעת אצבע, זיהוי פנים או נעילת המסך, בלי להקליד סיסמה. הסיסמה ממשיכה לעבוד, וטביעת האצבע עצמה נשארת בטלפון.</p></div>
      <QuickSignIn active={active} />
    </section>
  );
}
