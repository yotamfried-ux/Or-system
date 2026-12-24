"use client";
import { attemptState, noAnswer } from "@/lib/attempt";
import { startTransition, useActionState, useMemo, type FormEvent } from "react";
import qrcode from "qrcode-generator";
import { NewPasswordPair, PasswordField } from "@/components/auth/password-field";
import { Icon } from "@/components/ui/icons";
import { beginFactor, cancelFactor, changePassword, confirmFactor, removeFactor, requestEmailChange, saveContact, saveName, type EnrolState, type FormState } from "@/server/account-actions";

const dropped = (): FormState => ({ error: noAnswer, field: "form" });

function FormError({ state }: { state: FormState }) {
  return state.field === "form" && state.error ? <p className="banner banner--urgent" role="alert"><Icon name="alert" size={18} />{state.error}</p> : null;
}
/** Submitted by hand: React empties a form with an action even when the server refuses it. */
const keep = (action: (form: FormData) => void) => (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const form = new FormData(e.currentTarget);
  startTransition(() => action(form));
};
const err = (s: FormState, f: string) => (s.field === f ? s.error : undefined);

export function ChangePasswordForm({ temporary = false }: { temporary?: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(attemptState(changePassword, dropped), {});
  return (
    <form action={action} className="stack acct-form" noValidate>
      <PasswordField name="current" label={temporary ? "הסיסמה הזמנית" : "סיסמה נוכחית"} autoComplete="current-password" error={err(state, "current")} />
      <NewPasswordPair idPrefix="ac-new-" errors={{ password: err(state, "password"), confirm: err(state, "confirm") }} />
      <FormError state={state} />
      <button className="btn btn--primary acct-submit" type="submit" disabled={pending} aria-busy={pending}>{pending ? "מעדכנת…" : temporary ? "שמירה וכניסה למערכת" : "עדכון הסיסמה"}</button>
    </form>
  );
}

export function EmailChangeForm({ current, available }: { current: string; available: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(attemptState(requestEmailChange, dropped), {});
  if (!available) return <p className="muted">שינוי כתובת האימייל יתאפשר כששליחת האימיילים מהמערכת תופעל, כי הכתובת החדשה צריכה לאשר את עצמה בקישור. עד אז אפשר לבקש את השינוי מהצוות הטכני.</p>;
  if (state.ok) return <p className="banner banner--ok" role="status"><Icon name="check" size={18} />{state.ok}</p>;
  return (
    <form action={action} onSubmit={keep(action)} className="stack acct-form" noValidate>
      <div className="field">
        <label htmlFor="ac-email">כתובת אימייל חדשה</label>
        <input id="ac-email" name="email" type="email" className="input ltr" autoComplete="email" required placeholder={current}
          aria-invalid={err(state, "email") ? true : undefined} aria-describedby={err(state, "email") ? "ac-email-e" : "ac-email-h"} />
        <p id="ac-email-h" className="hint">נשלח קישור אישור לכתובת החדשה. עד שהיא מאושרת, נכנסים עם הכתובת הנוכחית.</p>
        {err(state, "email") && <p id="ac-email-e" className="error" role="alert"><Icon name="alert" size={16} />{err(state, "email")}</p>}
      </div>
      <PasswordField name="current" label="סיסמה נוכחית (לאישור)" autoComplete="current-password" error={err(state, "current")} />
      <FormError state={state} />
      <button className="btn btn--quiet acct-submit" type="submit" disabled={pending} aria-busy={pending}>{pending ? "שולחת…" : "שליחת קישור אישור"}</button>
    </form>
  );
}

function Qr({ text }: { text: string }) {
  const svg = useMemo(() => { const q = qrcode(0, "M"); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 5, margin: 3, scalable: true }); }, [text]);
  // nosemgrep -- SVG generated locally by qrcode-generator from a server-made otpauth URI; it contains only path data (reviewed MOM-SEC-S2).
  return <div className="acct-qr" role="img" aria-label="קוד QR לסריקה באפליקציית האימות" dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function FactorEnrol({ replacing }: { replacing: boolean }) {
  const [start, startAction, starting] = useActionState<EnrolState, FormData>(attemptState(beginFactor, dropped), {});
  const [conf, confAction, confirming] = useActionState<FormState, FormData>(attemptState(confirmFactor, dropped), {});
  if (!start.seed) return (
    <form action={startAction} className="stack acct-form" noValidate>
      <p>{replacing ? "בהחלפה, הקודים מהאפליקציה הקודמת מפסיקים לעבוד מיד, והאפליקציה החדשה פעילה אחרי אישור הקוד הראשון." : "כדי להתחיל, מאשרים את הסיסמה הנוכחית. מיד אחר כך יוצג קוד QR לסריקה."}</p>
      <PasswordField name="current" label="סיסמה נוכחית" autoComplete="current-password" error={err(start, "current")} />
      {start.error && start.field !== "current" && <p className="banner banner--warn" role="alert"><Icon name="alert" size={18} />{start.error}</p>}
      <button className="btn btn--primary acct-submit" type="submit" disabled={starting} aria-busy={starting}>{starting ? "מכינה…" : replacing ? "החלפת אפליקציית אימות" : "חיבור אפליקציית אימות"}</button>
    </form>
  );
  return (
    <div className="stack acct-enrol">
      <ol className="acct-steps">
        <li><b>פותחים אפליקציית אימות</b> בטלפון (למשל Google Authenticator או Microsoft Authenticator) ובוחרים להוסיף חשבון.</li>
        <li><b>סורקים את הקוד</b>. אם אי אפשר לסרוק, מקלידים את המפתח שמתחת לקוד.</li>
        <li><b>מזינים את הקוד בן 6 הספרות</b> שמופיע באפליקציה.</li>
      </ol>
      <div className="acct-enrol__grid">
        <Qr text={start.uri!} />
        <div className="stack-sm">
          <span className="meta">מפתח להקלדה ידנית (פרטי, לא לשתף):</span>
          <code className="acct-seed ltr" dir="ltr">{start.seed!.match(/.{4}/g)!.join(" ")}</code>
        </div>
      </div>
      <form action={confAction} className="stack acct-form" noValidate>
        <div className="field">
          <label htmlFor="ac-otp">קוד מהאפליקציה</label>
          <input id="ac-otp" name="otp" className="input ltr acct-otp" dir="ltr" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required
            aria-invalid={conf.error ? true : undefined} aria-describedby={conf.error ? "ac-otp-e" : undefined} />
          {conf.error && <p id="ac-otp-e" className="error" role="alert"><Icon name="alert" size={16} />{conf.error}</p>}
        </div>
        <div className="row">
          <button className="btn btn--primary acct-submit" type="submit" disabled={confirming} aria-busy={confirming}>{confirming ? "מאמתת…" : "אישור והפעלה"}</button>
        </div>
      </form>
      <form action={cancelFactor}><button className="btn btn--ghost btn--sm" type="submit">ביטול</button></form>
    </div>
  );
}

/** Saved feedback that is announced to screen readers and fades in (respecting reduced motion via ds tokens). */
function Saved({ text }: { text?: string }) {
  return text ? <p className="acct-saved" role="status"><Icon name="check" size={16} />{text}</p> : null;
}

export function NameForm({ current }: { current: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(attemptState(saveName, dropped), {});
  return (
    <form action={action} onSubmit={keep(action)} className="stack-sm acct-form" noValidate>
      <div className="field">
        <label htmlFor="ac-name">שם מלא</label>
        <div className="acct-inline">
          <input id="ac-name" name="name" className="input" defaultValue={current} autoComplete="name" maxLength={120} required
            aria-invalid={err(state, "name") ? true : undefined} aria-describedby={err(state, "name") ? "ac-name-e" : undefined} />
          <button className="btn btn--quiet" type="submit" disabled={pending} aria-busy={pending}>{pending ? "שומרת…" : "שמירה"}</button>
        </div>
        {err(state, "name") && <p id="ac-name-e" className="error" role="alert"><Icon name="alert" size={16} />{err(state, "name")}</p>}
      </div>
      <FormError state={state} />
      <Saved text={state.ok} />
    </form>
  );
}

export function ContactForm({ phone, city }: { phone: string; city: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(attemptState(saveContact, dropped), {});
  return (
    <form action={action} onSubmit={keep(action)} className="stack acct-form" noValidate>
      <div className="acct-pair">
        <div className="field">
          <label htmlFor="ac-phone">טלפון</label>
          <input id="ac-phone" name="phone" type="tel" className="input ltr" defaultValue={phone} autoComplete="tel" inputMode="tel" maxLength={35} required
            aria-invalid={err(state, "phone") ? true : undefined} aria-describedby={err(state, "phone") ? "ac-phone-e" : undefined} />
          {err(state, "phone") && <p id="ac-phone-e" className="error" role="alert"><Icon name="alert" size={16} />{err(state, "phone")}</p>}
        </div>
        <div className="field">
          <label htmlFor="ac-city">עיר</label>
          <input id="ac-city" name="city" className="input" defaultValue={city} autoComplete="address-level2" maxLength={200} required
            aria-invalid={err(state, "city") ? true : undefined} aria-describedby={err(state, "city") ? "ac-city-e" : undefined} />
          {err(state, "city") && <p id="ac-city-e" className="error" role="alert"><Icon name="alert" size={16} />{err(state, "city")}</p>}
        </div>
      </div>
      <FormError state={state} />
      <Saved text={state.ok} />
      <button className="btn btn--quiet acct-submit" type="submit" disabled={pending} aria-busy={pending}>{pending ? "שומרת…" : "שמירת פרטי הקשר"}</button>
    </form>
  );
}

export function RemoveFactorForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(attemptState(removeFactor, dropped), {});
  return (
    <form action={action} className="stack acct-form" noValidate>
      <p>אחרי הניתוק, הכניסה לחשבון תהיה עם סיסמה בלבד. אפשר לחבר אפליקציה מחדש בכל רגע.</p>
      <PasswordField name="current" label="סיסמה נוכחית (לאישור)" autoComplete="current-password" error={err(state, "current")} />
      <FormError state={state} />
      {state.error && state.field !== "current" && state.field !== "form" && <p className="banner banner--warn" role="alert"><Icon name="alert" size={18} />{state.error}</p>}
      <button className="btn btn--quiet acct-submit" type="submit" disabled={pending} aria-busy={pending}>{pending ? "מנתקת…" : "ניתוק אפליקציית האימות"}</button>
    </form>
  );
}
