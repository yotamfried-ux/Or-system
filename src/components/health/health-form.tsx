"use client";
import { useState, useTransition } from "react";
import { submitHealth } from "./actions";
import {localDate} from "@/lib/dates";
import intake from "@/content/intake.json";
import type { HealthContent } from "@/lib/onboarding";

export function HealthForm({ content, defaultName, onDone }: { content: HealthContent; defaultName: string; onDone?: (clearanceRequired: boolean) => void }) {
  const [pending, start] = useTransition();
  const [answers, setAnswers] = useState<Record<string, boolean | undefined>>({});
  const [name, setName] = useState(defaultName); const [req] = useState(() => crypto.randomUUID());
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [details,setDetails]=useState("");
  const [limitations,setLimitations]=useState("");
  const locked=pending||!!msg?.ok;
  const positive=Object.values(answers).includes(true);
  const missing = content.questions.filter((q) => answers[q.id] === undefined).length;
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); setMsg(null);
      if (missing) { setMsg({ ok: false, text: `נשארו ${missing} שאלות בלי תשובה.` }); return; }
      start(async () => { const r = await submitHealth(content.id, answers as Record<string, boolean>, name, req, limitations, positive?details:"");
        if (r.ok) { setMsg({ ok: true, text: r.data.clearanceRequired ? "ההצהרה נחתמה. לפי התשובות נדרש אישור רפואי לפני תחילת האימונים. אפשר לבדוק את מצבו בחשבון." : "ההצהרה נחתמה." }); onDone?.(r.data.clearanceRequired); }
        else setMsg({ ok: false, text: r.message }); }); }}>
      <p className="req-key"><b aria-hidden="true">*</b> שדה חובה</p>
      <label className="field">{intake.limitations} (רשות)<textarea disabled={locked} className="textarea" value={limitations} maxLength={4000} onChange={e=>setLimitations(e.target.value)}/></label>
      <p className="meta">{content.title}</p>
      {content.questions.map((q, i) => (
        <fieldset disabled={locked} key={q.id} className="hf-q"><legend><span className="num">{i + 1}.</span> {q.text}</legend>
          <div className="choices">
            <label className="choice"><input type="radio" required name={q.id} checked={answers[q.id] === false} onChange={() => setAnswers({ ...answers, [q.id]: false })} /><span>לא</span></label>
            <label className="choice"><input type="radio" required name={q.id} checked={answers[q.id] === true} onChange={() => setAnswers({ ...answers, [q.id]: true })} /><span>כן</span></label>
          </div>
        </fieldset>
      ))}
      {positive&&<label className="field">{intake.details}<textarea disabled={locked} className="textarea" required maxLength={4000} value={details} onChange={e=>setDetails(e.target.value)}/></label>}
      <div className="field"><label htmlFor="hf-name">חתימה: שם מלא</label><input disabled={locked} id="hf-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={200} autoComplete="name" /></div>
      <p>תאריך חתימה · <bdi>{localDate(new Date())}</bdi></p>
      {content.instructions&&<p className="meta">{content.instructions}</p>}
      {msg && <p className={`banner ${msg.ok ? "banner--ok" : "banner--urgent"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
      <button className="btn btn--primary" style={{ justifySelf: "start" }} disabled={pending || msg?.ok}>{pending ? "חתימה…" : "חתימה על ההצהרה"}</button>
    </form>
  );
}
