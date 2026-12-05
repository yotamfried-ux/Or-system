"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { submitCheckin, type CheckinAnswers } from "./actions";
import { Icon } from "@/components/ui/icons";

const scales: [keyof CheckinAnswers, string, string, string][] = [
  ["energy", "אנרגיה", "נמוכה מאוד", "גבוהה מאוד"], ["sleep", "שינה", "גרועה", "מצוינת"], ["load", "עומס באימונים", "קל מדי", "כבד מדי"], ["recovery", "התאוששות", "איטית", "מהירה"],
  ["hunger", "רעב", "כמעט אין", "הרבה"], ["fullness", "שובע", "כמעט אין", "הרבה"], ["habits", "הרגלים", "קשה להתמיד", "מתמידה"],
];

export function CheckinForm({ id, proteinMode }: { id: string; proteinMode: string }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [v, setV] = useState<Record<string, string>>({});
  const [pain, setPain] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const num = (k: string) => (v[k] ?? "").trim() === "" ? null : Number(v[k].replace(",", "."));
  return (
    <form className="stack ck-form" noValidate onSubmit={(e) => { e.preventDefault(); setMsg(null);
      const a = { weight_kg: num("weight_kg") ?? 0, average_steps: num("average_steps"), protein_grams: proteinMode === "hidden" ? null : num("protein_grams"),
        energy: Number(v.energy), sleep: Number(v.sleep), load: Number(v.load), recovery: Number(v.recovery), hunger: Number(v.hunger), fullness: Number(v.fullness), habits: Number(v.habits),
        pain, pain_notes: pain ? (v.pain_notes ?? "") : null, worked: v.worked ?? "", challenge: v.challenge ?? "" } as CheckinAnswers;
      start(async () => { const r = await submitCheckin(id, a); if (r.ok) { setMsg({ ok: true, text: "השאלון נשלח לאור." }); router.refresh(); } else setMsg({ ok: false, text: r.message }); }); }}>
      <fieldset className="panel stack"><legend className="ck-legend">מדדים השבוע</legend>
        <div className="ck-row">
          <div className="field"><label htmlFor="ck-w">משקל (ק״ג)</label><input id="ck-w" className="input num" inputMode="decimal" required value={v.weight_kg ?? ""} onChange={(e) => setV({ ...v, weight_kg: e.target.value })} /></div>
          <div className="field"><label htmlFor="ck-s">ממוצע צעדים ביום <span className="meta">(רשות)</span></label><input id="ck-s" className="input num" inputMode="numeric" value={v.average_steps ?? ""} onChange={(e) => setV({ ...v, average_steps: e.target.value })} /></div>
          {proteinMode !== "hidden" && <div className="field"><label htmlFor="ck-p">חלבון ממוצע ביום (גרם){proteinMode === "optional" && <span className="meta"> (רשות)</span>}</label><input id="ck-p" className="input num" inputMode="numeric" value={v.protein_grams ?? ""} onChange={(e) => setV({ ...v, protein_grams: e.target.value })} />{proteinMode === "required" && <span className="meta">אם רשמת חלבון ביומן, הממוצע יחושב משם.</span>}</div>}
        </div>
      </fieldset>
      <fieldset className="panel stack"><legend className="ck-legend">איך היה השבוע (1–5)</legend>
        {scales.map(([k, label, lo, hi]) => (
          <div key={k} className="ck-scale" role="radiogroup" aria-labelledby={`sl-${k}`}>
            <span id={`sl-${k}`} className="ck-scale__l">{label}</span>
            <div className="ck-scale__opts">{[1, 2, 3, 4, 5].map((n) => <label key={n} className="choice"><input type="radio" name={k} value={n} checked={v[k] === String(n)} onChange={() => setV({ ...v, [k]: String(n) })} /><span className="num">{n}</span></label>)}</div>
            <span className="ck-scale__ends meta"><span>1 = {lo}</span><span>5 = {hi}</span></span>
          </div>
        ))}
      </fieldset>
      <fieldset className="panel stack"><legend className="ck-legend">במילים</legend>
        <div className="field"><label htmlFor="ck-wk">מה עבד השבוע?</label><textarea id="ck-wk" className="textarea" required maxLength={2000} value={v.worked ?? ""} onChange={(e) => setV({ ...v, worked: e.target.value })} /></div>
        <div className="field"><label htmlFor="ck-ch">מה היה מאתגר?</label><textarea id="ck-ch" className="textarea" required maxLength={2000} value={v.challenge ?? ""} onChange={(e) => setV({ ...v, challenge: e.target.value })} /></div>
        <label className="ck-check"><input type="checkbox" checked={pain} onChange={(e) => setPain(e.target.checked)} /> היה כאב או אי-נוחות השבוע</label>
        {pain && <div className="field"><label htmlFor="ck-pn">איפה ומתי? <span className="meta">(רשות)</span></label><textarea id="ck-pn" className="textarea" maxLength={2000} value={v.pain_notes ?? ""} onChange={(e) => setV({ ...v, pain_notes: e.target.value })} /><span className="meta">כאב חד או חשד לפציעה: יש לעצור את האימון ולפנות לעזרה רפואית. אפשר גם לדווח לאור מתוך האימון.</span></div>}
      </fieldset>
      {msg && <p className={`banner ${msg.ok ? "banner--ok" : "banner--urgent"}`} role={msg.ok ? "status" : "alert"}><Icon name={msg.ok ? "check" : "alert"} />{msg.text}</p>}
      <button className="btn btn--primary btn--block" disabled={pending}>{pending ? "שולח…" : "שליחת השאלון"}</button>
    </form>
  );
}
