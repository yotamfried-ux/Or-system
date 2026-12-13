"use client";
import { useActionState, useMemo } from "react";
import qrcode from "qrcode-generator";
import { NewPasswordPair, PasswordField } from "@/components/auth/password-field";
import { Icon } from "@/components/ui/icons";
import { beginFactor, cancelFactor, changePassword, confirmFactor, requestEmailChange, type EnrolState, type FormState } from "./actions";

function FormError({ state }: { state: FormState }) {
  return state.field === "form" && state.error ? <p className="banner banner--urgent" role="alert"><Icon name="alert" size={18} />{state.error}</p> : null;
}
const err = (s: FormState, f: string) => (s.field === f ? s.error : undefined);

export function ChangePasswordForm({ temporary = false }: { temporary?: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(changePassword, {});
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
  const [state, action, pending] = useActionState<FormState, FormData>(requestEmailChange, {});
  if (!available) return <p className="muted">שינוי כתובת האימייל יתאפשר כששליחת האימיילים מהמערכת תופעל, כי הכתובת החדשה צריכה לאשר את עצמה בקישור. עד אז אפשר לבקש את השינוי מהצוות הטכני.</p>;
  if (state.ok) return <p className="banner banner--ok" role="status"><Icon name="check" size={18} />{state.ok}</p>;
  return (
    <form action={action} className="stack acct-form" noValidate>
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
  return <div className="acct-qr" role="img" aria-label="קוד QR לסריקה באפליקציית האימות" dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function FactorEnrol({ replacing }: { replacing: boolean }) {
  const [start, startAction, starting] = useActionState<EnrolState, FormData>(beginFactor, {});
  const [conf, confAction, confirming] = useActionState<FormState, FormData>(confirmFactor, {});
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
