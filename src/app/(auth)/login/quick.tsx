"use client";
import { startAuthentication } from "@simplewebauthn/browser";
import { useState, useTransition } from "react";
import { quickOptions, quickSignIn } from "../actions";
import { Icon } from "@/components/ui/icons";

/** Shown only in a browser where the account's owner turned it on (src/server/auth.ts, or_quick). */
export function QuickLogin({ next }: { next: string }) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const run = () => start(async () => {
    setError("");
    const options = await quickOptions();
    if (!options) { setError("הכניסה המהירה לא זמינה כרגע. אפשר להיכנס עם הסיסמה."); return; }
    const signed = await startAuthentication({ optionsJSON: options }).catch(() => null);
    if (!signed) { setError("הזיהוי לא הושלם. אפשר לנסות שוב או להיכנס עם הסיסמה."); return; }
    const refused = await quickSignIn(signed, next);
    if (refused?.error) setError(refused.error);
  });
  return (
    <div className="stack-sm auth-quick">
      <button type="button" className="btn btn--primary btn--block" onClick={run} disabled={pending} aria-busy={pending}>
        <Icon name="fingerprint" />{pending ? "ממתינים לאישור במכשיר…" : "כניסה עם טביעת אצבע או פנים"}
      </button>
      {error && <p className="banner banner--urgent" role="alert"><Icon name="alert" size={18} />{error}</p>}
      <p className="auth-or"><span>או עם סיסמה</span></p>
    </div>
  );
}
