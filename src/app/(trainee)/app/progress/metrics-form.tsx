"use client";
import { attempt } from "@/lib/attempt";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { guideTo } from "@/components/required-guide";
import { recordMetrics } from "./actions";

const circ: [string, string][] = [["waist", "מותן"], ["abdomen","בטן"], ["hips", "אגן"], ["chest", "חזה"], ["arm", "זרוע"], ["thigh", "ירך"]];

export function MetricsForm({ today, openCirc = false }: { today: string; openCirc?: boolean }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [v, setV] = useState<Record<string, string>>({ date: today });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const n = (k: string) => (v[k] ?? "").trim() === "" ? null : Number(v[k].replace(",", "."));
  const field = (k: string, label: string, mode: "decimal" | "numeric" = "decimal") => (
    <div className="field" key={k}><label htmlFor={`m-${k}`}>{label}</label><input id={`m-${k}`} className="input num" inputMode={mode} value={v[k] ?? ""} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></div>
  );
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); setMsg(null);
      const c: Record<string, number> = {}; for (const [k] of circ) { const x = n(k); if (x !== null) c[k] = x; }
      const limits: [string, number, number, string][] = [["weight", 0.01, 9999, "משקל בק״ג, למשל 62.5"], ["steps", 0, 1_000_000, "מספר שלם של צעדים"], ["bodyFat", 0, 100, "אחוז בין 0 ל-100"], ...circ.map(([k]): [string, number, number, string] => [k, 0.1, 9999, "מידה בס״מ, למשל 71.5"])];
      const wrong = limits.find(([k, min, max]) => { const x = n(k); return x !== null && !(x >= min && x <= max && (k !== "steps" || Number.isInteger(x))); });
      if (wrong) return guideTo(document.getElementById(`m-${wrong[0]}`), wrong[3]);
      if (!v.note?.trim() && limits.every(([k]) => n(k) === null)) return guideTo(document.getElementById("m-weight"), "צריך למלא לפחות מדד אחד או תחושה כללית");
      start(async () => { const r = await attempt(() => recordMetrics({ date: v.date, weight: n("weight"), steps: n("steps"), bodyFat: n("bodyFat"), circumferences: c, note: v.note ?? "" }));
        setMsg({ ok: r.ok, text: r.ok ? "המדידה נשמרה." : r.message }); if (r.ok) { setV({ date: v.date }); router.refresh(); } }); }}>
      <div className="field" style={{ maxWidth: 220 }}><label htmlFor="m-date">תאריך המדידה</label><input id="m-date" type="date" className="input" value={v.date} max={today} onChange={(e) => setV({ ...v, date: e.target.value })} /></div>
      <div className="pg-grid">{field("weight", "משקל (ק״ג)")}{field("steps", "צעדים", "numeric")}{field("bodyFat", "אחוז שומן (רשות)")}</div>
      <details open={openCirc}><summary className="pg-sum">היקפים בס״מ{openCirc ? " · הגיע הזמן למדידה לפי התדירות שנקבעה" : " (רשות)"}</summary><div className="pg-grid" style={{ marginTop: 10 }}>{circ.map(([k, l]) => field(k, l))}</div></details>
      <div className="field"><label htmlFor="m-note">תחושה כללית</label><textarea id="m-note" className="textarea" maxLength={1000} rows={3} placeholder="איך הגוף מרגיש השבוע? שינה, אנרגיה, כאבים, מצב רוח — כל מה שחשוב שאור תדע." value={v.note ?? ""} onChange={(e) => setV({ ...v, note: e.target.value })} /><span className="hint">רשות. נשמר עם המדידה ומוצג רק לך ולאור.</span></div>
      {msg && <p className={`banner ${msg.ok ? "banner--ok" : "banner--urgent"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
      <button className="btn btn--primary" style={{ justifySelf: "start" }} disabled={pending}>{pending ? "שומר…" : "שמירת המדידה"}</button>
    </form>
  );
}
