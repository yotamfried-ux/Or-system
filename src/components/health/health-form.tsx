"use client";
import { useState, useTransition } from "react";
import { submitHealth } from "./actions";
import type { HealthContent } from "@/lib/onboarding";

export function HealthForm({ content, defaultName, onDone }: { content: HealthContent; defaultName: string; onDone?: (clearanceRequired: boolean) => void }) {
  const [pending, start] = useTransition();
  const [answers, setAnswers] = useState<Record<string, boolean | undefined>>({});
  const [name, setName] = useState(defaultName); const [req] = useState(() => crypto.randomUUID());
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const missing = content.questions.filter((q) => answers[q.id] === undefined).length;
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); setMsg(null);
      if (missing) { setMsg({ ok: false, text: `נשארו ${missing} שאלות בלי תשובה.` }); return; }
      start(async () => { const r = await submitHealth(content.id, answers as Record<string, boolean>, name, req);
        if (r.ok) { setMsg({ ok: true, text: r.data.clearanceRequired ? "ההצהרה נחתמה. לפי התשובות נדרש אישור רפואי לפני תחילת האימונים — אור תעדכן אותך בהמשך." : "ההצהרה נחתמה." }); onDone?.(r.data.clearanceRequired); }
        else setMsg({ ok: false, text: r.message }); }); }}>
      <p className="meta">{content.title}</p>
      {content.questions.map((q, i) => (
        <fieldset key={q.id} className="hf-q"><legend><span className="num">{i + 1}.</span> {q.text}</legend>
          <div className="choices">
            <label className="choice"><input type="radio" name={q.id} checked={answers[q.id] === false} onChange={() => setAnswers({ ...answers, [q.id]: false })} /><span>לא</span></label>
            <label className="choice"><input type="radio" name={q.id} checked={answers[q.id] === true} onChange={() => setAnswers({ ...answers, [q.id]: true })} /><span>כן</span></label>
          </div>
        </fieldset>
      ))}
      <div className="field"><label htmlFor="hf-name">חתימה: שם מלא</label><input id="hf-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={200} autoComplete="name" /></div>
      <p className="meta">ההצהרה נשמרת באופן פרטי ותקפה לשנתיים. תשובה ״כן״ אינה פוסלת, אלא מחייבת אישור רפואי לפני תחילת האימונים.</p>
      {msg && <p className={`banner ${msg.ok ? "banner--ok" : "banner--urgent"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
      <button className="btn btn--primary" style={{ justifySelf: "start" }} disabled={pending || msg?.ok}>{pending ? "חותמת…" : "חתימה על ההצהרה"}</button>
    </form>
  );
}
