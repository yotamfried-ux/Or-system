"use client";
import "./lead-form.css";
import { useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/icons";

type State = { kind: "idle" } | { kind: "sending" } | { kind: "sent"; receivedAt: string } | {kind:"uncertain"} | { kind: "error"; message: string; field?: string };

// LP05: the id stays the same across retries so a double submit or retry never creates two leads.
export function LeadForm({ plans }: { plans: { code: string; title: string }[] }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [kind, setKind] = useState<"phone" | "email">("phone");
  // Keep ambiguous submissions in memory only. Retrying reuses the exact
  // bytes even if autofill or a script changes a field in the meantime.
  const pending = useRef<{id:string;body:string}|null>(null);
  const busy = useRef(false);
  const locked = state.kind==="sending" || state.kind==="uncertain";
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
      if(busy.current) return;
      if(!pending.current) {
        const f = new FormData(e.currentTarget);
        const id=crypto.randomUUID();
        pending.current={id,body:JSON.stringify({
          id, name:String(f.get("name")??""),contactKind:kind,contact:String(f.get("contact")??""),
          planCode:String(f.get("plan")??""),message:String(f.get("message")??""),noticeVersion:1,website:String(f.get("website")??""),
        })};
      }
      busy.current=true;
      setState({ kind: "sending" });
      try {
        const res = await fetch("/api/v1/leads", { method:"POST", headers:{"content-type":"application/json"},
          body:pending.current.body,signal:AbortSignal.timeout(20000) });
        const body = await res.json().catch(() => null);
        if (res.status === 201 && body?.id===pending.current.id && Number.isFinite(Date.parse(body.receivedAt))) {
          pending.current=null;
          return setState({ kind: "sent", receivedAt: body.receivedAt });
        }
        if(![400,404,409,429].includes(res.status)) return setState({kind:"uncertain"});
        pending.current=null;
        if(res.status===404) return setState({kind:"error",message:"כרגע אי אפשר לשלוח פנייה דרך האתר."});
        if(res.status===409) return setState({kind:"error",message:"פנייה קודמת כבר נשמרה עם פרטים אחרים. שליחה נוספת תיצור פנייה חדשה."});
        if (res.status === 400) return setState({ kind: "error", field: body?.error?.field, message: body?.error?.field === "contact" ? (kind === "phone" ? "מספר הטלפון לא נראה תקין." : "כתובת האימייל לא נראית תקינה.") : body?.error?.field === "name" ? "נא לכתוב שם (לפחות 2 תווים)." : "יש שדה שלא מולא כראוי." });
        if (res.status === 429) return setState({ kind: "error", message: "נשלחו כבר כמה פניות מהמכשיר הזה. אפשר לנסות שוב בעוד שעה." });
      } catch {
        setState({kind:"uncertain"});
      } finally {
        busy.current=false;
      }
    }}>
      <div className="field">
        <label htmlFor="lead-name">שם</label>
        <input id="lead-name" disabled={locked} name="name" className="input" autoComplete="name" required minLength={2} maxLength={80} aria-invalid={state.kind === "error" && state.field === "name" ? true : undefined} />
      </div>
      <div className="lp-form__reach"><fieldset className="field" disabled={locked}>
        <legend>איך לחזור אליך?</legend>
        <div className="choices">
          <label className="choice"><input type="radio" name="kind" checked={kind === "phone"} onChange={() => setKind("phone")} /><span>טלפון</span></label>
          <label className="choice"><input type="radio" name="kind" checked={kind === "email"} onChange={() => setKind("email")} /><span>אימייל</span></label>
        </div>
      </fieldset>
      <div className="field">
        <label htmlFor="lead-contact">{kind === "phone" ? "מספר טלפון" : "כתובת אימייל"}</label>
        <input id="lead-contact" disabled={locked} name="contact" className="input ltr" type={kind === "phone" ? "tel" : "email"} inputMode={kind === "phone" ? "tel" : "email"} autoComplete={kind === "phone" ? "tel" : "email"} required aria-invalid={state.kind === "error" && state.field === "contact" ? true : undefined} />
      </div></div>
      {plans.length > 0 && (
        <div className="field lp-form__wide">
          <label htmlFor="lead-plan">מסלול שמעניין אותך <span className="meta">(רשות)</span></label>
          <select id="lead-plan" disabled={locked} name="plan" className="select"><option value="">עוד לא יודע/ת</option>{plans.map((p) => <option key={p.code} value={p.code}>{p.title}</option>)}</select>
        </div>
      )}
      <div className="field">
        <label htmlFor="lead-msg">משהו שחשוב לך שאור תדע? <span className="meta">(רשות)</span></label>
        <textarea id="lead-msg" disabled={locked} name="message" className="textarea" maxLength={1000} />
        <p className="hint">בלי פרטים רפואיים, בבקשה. את זה נשמור לשלב ההצטרפות.</p>
      </div>
      <div className="lp-hp" aria-hidden="true"><label htmlFor="lead-web">אתר</label><input id="lead-web" name="website" tabIndex={-1} autoComplete="off" /></div>
      {state.kind==="uncertain" && <p className="banner banner--urgent" role="alert">לא קיבלנו אישור. ייתכן שהפנייה נשמרה. אפשר לנסות שוב באותו חלון עם אותם הפרטים בלי ליצור כפילות.</p>}
      {state.kind === "error" && <p className="banner banner--urgent" role="alert"><Icon name="alert" />{state.message}</p>}
      <p className="hint">הפרטים ישמשו רק כדי לחזור אליך לגבי הפנייה. <Link href="/privacy">מדיניות הפרטיות</Link></p>
      <button className="btn btn--primary btn--block" type="submit" disabled={state.kind === "sending"} aria-busy={state.kind === "sending"}>{state.kind === "sending" ? "שולח…" : state.kind==="uncertain" ? "ניסיון חוזר עם אותם הפרטים" : "שליחת פנייה"}</button>
    </form>
  );
}
