"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/icons";

type State = { kind: "idle" } | { kind: "sending" } | { kind: "sent"; receivedAt: string } | { kind: "error"; message: string; field?: string };

// LP05: the id stays the same across retries so a double submit or retry never creates two leads.
export function LeadForm({ plans }: { plans: { code: string; title: string }[] }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [kind, setKind] = useState<"phone" | "email">("phone");
  const idRef = useRef<string>(crypto.randomUUID());
  if (state.kind === "sent") return (
    <div className="lp-form lp-form--done" role="status">
      <Icon name="check" size={28} />
      <h3>הפנייה התקבלה</h3>
      <p>אור תחזור אליך בהקדם. אין צורך לעשות שום דבר נוסף.</p>
    </div>
  );
  return (
    <form className="lp-form" noValidate onSubmit={async (e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      setState({ kind: "sending" });
      try {
        const res = await fetch("/api/v1/leads", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
          id: idRef.current, name: String(f.get("name") ?? ""), contactKind: kind, contact: String(f.get("contact") ?? ""),
          planCode: String(f.get("plan") ?? ""), message: String(f.get("message") ?? ""), noticeVersion: 1, website: String(f.get("website") ?? ""),
        }) });
        const body = await res.json().catch(() => ({}));
        if (res.status === 201) return setState({ kind: "sent", receivedAt: body.receivedAt });
        if (res.status === 400) return setState({ kind: "error", field: body?.error?.field, message: body?.error?.field === "contact" ? (kind === "phone" ? "מספר הטלפון לא נראה תקין." : "כתובת האימייל לא נראית תקינה.") : body?.error?.field === "name" ? "נא לכתוב שם (לפחות 2 תווים)." : "יש שדה שלא מולא כראוי." });
        if (res.status === 429) return setState({ kind: "error", message: "נשלחו כבר כמה פניות מהמכשיר הזה. אפשר לנסות שוב בעוד שעה." });
        setState({ kind: "error", message: "הפנייה לא נשלחה. הפרטים נשארו בטופס — אפשר לנסות שוב." });
      } catch {
        setState({ kind: "error", message: "אין חיבור כרגע. הפרטים נשארו בטופס — אפשר לנסות שוב." });
      }
    }}>
      <div className="field">
        <label htmlFor="lead-name">שם</label>
        <input id="lead-name" name="name" className="input" autoComplete="name" required minLength={2} maxLength={80} aria-invalid={state.kind === "error" && state.field === "name" ? true : undefined} />
      </div>
      <div className="lp-form__reach"><fieldset className="field">
        <legend>איך לחזור אליך?</legend>
        <div className="choices">
          <label className="choice"><input type="radio" name="kind" checked={kind === "phone"} onChange={() => setKind("phone")} /><span>טלפון</span></label>
          <label className="choice"><input type="radio" name="kind" checked={kind === "email"} onChange={() => setKind("email")} /><span>אימייל</span></label>
        </div>
      </fieldset>
      <div className="field">
        <label htmlFor="lead-contact">{kind === "phone" ? "מספר טלפון" : "כתובת אימייל"}</label>
        <input id="lead-contact" name="contact" className="input ltr" type={kind === "phone" ? "tel" : "email"} inputMode={kind === "phone" ? "tel" : "email"} autoComplete={kind === "phone" ? "tel" : "email"} required aria-invalid={state.kind === "error" && state.field === "contact" ? true : undefined} />
      </div></div>
      {plans.length > 0 && (
        <div className="field lp-form__wide">
          <label htmlFor="lead-plan">מסלול שמעניין אותך <span className="meta">(רשות)</span></label>
          <select id="lead-plan" name="plan" className="select"><option value="">עוד לא יודע/ת</option>{plans.map((p) => <option key={p.code} value={p.code}>{p.title}</option>)}</select>
        </div>
      )}
      <div className="field">
        <label htmlFor="lead-msg">משהו שחשוב לך שאור תדע? <span className="meta">(רשות)</span></label>
        <textarea id="lead-msg" name="message" className="textarea" maxLength={1000} />
        <p className="hint">בלי פרטים רפואיים, בבקשה. את זה נשמור לשלב ההצטרפות.</p>
      </div>
      <div className="lp-hp" aria-hidden="true"><label htmlFor="lead-web">אתר</label><input id="lead-web" name="website" tabIndex={-1} autoComplete="off" /></div>
      {state.kind === "error" && <p className="banner banner--urgent" role="alert"><Icon name="alert" />{state.message}</p>}
      <p className="hint">הפרטים ישמשו רק כדי לחזור אליך לגבי הפנייה. <Link href="/privacy">מדיניות הפרטיות</Link></p>
      <button className="btn btn--primary btn--block" type="submit" disabled={state.kind === "sending"} aria-busy={state.kind === "sending"}>{state.kind === "sending" ? "שולח…" : "שליחת פנייה"}</button>
    </form>
  );
}
