"use client";
import { attempt } from "@/lib/attempt";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useState, useTransition } from "react";
import { Ask } from "@/components/ask";
import { guideTo } from "@/components/required-guide";
import { dateText, doubt, METRICS, parsed, refused, TAPE, withUnit, type Known, type MetricKey } from "@/lib/measurements";
import { recordMetrics } from "./actions";

const keys = METRICS.map((m) => m.key);

/** One day at once, today or an earlier one: whatever was measured that day, and how it felt. */
export function MetricsForm({ today, last }: { today: string; last: Partial<Record<MetricKey, Known>> }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [v, setV] = useState<Record<string, string>>({ date: today });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [doubts, setDoubts] = useState<{ key: MetricKey; text: string }[]>([]);
  useEffect(() => { if (location.hash === "#m-weight") document.getElementById("m-weight")?.focus(); }, []);
  const n = (k: MetricKey) => parsed(v[k], k);
  const set = (k: string, value: string) => { setV({ ...v, [k]: value }); setDoubts([]); };
  const field = (k: MetricKey, label: string) => (
    <div className="field"><label htmlFor={`m-${k}`}>{label}</label><input id={`m-${k}`} className="input num" inputMode={k === "steps" ? "numeric" : "decimal"} autoComplete="off" value={v[k] ?? ""} onChange={(e) => set(k, e.target.value)} aria-describedby={last[k] ? `m-${k}-h` : undefined} />
      {last[k] && <span className="hint" id={`m-${k}-h`}>{last[k].date === v.date ? `בתאריך הזה כבר נרשם ${withUnit(k, last[k].value)}. ערך חדש יחליף אותו.` : `בפעם הקודמת: ${withUnit(k, last[k].value)}, ב־${dateText(last[k].date)}`}</span>}</div>
  );
  const save = () => { setDoubts([]); start(async () => {
    const r = await attempt(() => recordMetrics({ date: v.date, weight: n("weight"), steps: n("steps"), bodyFat: n("bodyFat"), circumferences: Object.fromEntries(TAPE.flatMap((m) => { const x = n(m.key); return x === null ? [] : [[m.key, x]]; })), note: v.note ?? "" }));
    setMsg({ ok: r.ok, text: r.ok ? "המדידה נשמרה." : r.message }); if (r.ok) { setV({ date: v.date }); router.refresh(); }
  }); };
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); setMsg(null);
      for (const k of keys) { const why = refused(k, n(k)); if (why) return guideTo(document.getElementById(`m-${k}`), why); }
      if (!v.note?.trim() && keys.every((k) => n(k) === null)) return guideTo(document.getElementById("m-weight"), "צריך למלא לפחות מדד אחד או תחושה כללית");
      const found = keys.flatMap((k) => { const x = n(k), text = x === null ? null : doubt(k, x, last[k]); return text ? [{ key: k, text }] : []; });
      if (found.length) return setDoubts(found);
      save(); }}>
      <div className="pg-two">{field("weight", "משקל (ק״ג)")}
        <div className="field"><label htmlFor="m-date">תאריך המדידה</label><input id="m-date" type="date" className="input" required value={v.date} max={today} onChange={(e) => set("date", e.target.value)} /></div></div>
      <details className="pg-more"><summary>הוספת צעדים, אחוז שומן או תחושה (רשות)</summary><div className="stack">
        <div className="pg-two">{field("steps", "צעדים")}{field("bodyFat", "אחוז שומן")}</div>
        <div className="field"><label htmlFor="m-note">תחושה כללית</label><textarea id="m-note" className="textarea" maxLength={1000} rows={3} placeholder="איך הגוף מרגיש השבוע? שינה, אנרגיה, כאבים, מצב רוח, כל מה שחשוב שאור תדע." value={v.note ?? ""} onChange={(e) => set("note", e.target.value)} /><span className="hint">נשמר עם המדידה ומוצג רק לך ולאור.</span></div>
      </div></details>
      <details className="pg-more"><summary>הוספת היקפים (רשות)</summary><div className="pg-two">{TAPE.map((m) => <Fragment key={m.key}>{field(m.key, `${m.label} (${m.unit})`)}</Fragment>)}</div></details>
      {msg && <p className={`banner ${msg.ok ? "banner--ok" : "banner--urgent"}`} role={msg.ok ? "status" : "alert"}><span>{msg.text}{msg.ok && <> <Link href="/app/progress?part=results">לתוצאות</Link></>}</span></p>}
      {doubts.length > 0 ? <Ask title="לשמור את המספר הזה?" yes="כן, לשמור" no="תיקון" onYes={save} onNo={() => { setDoubts([]); document.getElementById(`m-${doubts[0].key}`)?.focus(); }}>{doubts.map((d) => <p key={d.key}>{d.text}</p>)}</Ask>
        : <button className="btn btn--primary" style={{ justifySelf: "start" }} disabled={pending}>{pending ? "שומר…" : "שמירת המדידה"}</button>}
    </form>
  );
}
