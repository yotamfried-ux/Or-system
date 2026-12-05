"use client";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { scheduleWorkout } from "./actions";
import { Icon } from "@/components/ui/icons";

export type Option = { relationshipId: string; name: string; assignmentId: string; programName: string; workouts: { key: string; name: string }[] };

export function ScheduleForm({ options, defaultRel, defaultDate }: { options: Option[]; defaultRel?: string; defaultDate: string }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [rel, setRel] = useState(options.find((o) => o.relationshipId === defaultRel)?.relationshipId ?? options[0]?.relationshipId ?? "");
  const opt = useMemo(() => options.find((o) => o.relationshipId === rel), [options, rel]);
  const [key, setKey] = useState(opt?.workouts[0]?.key ?? "");
  const [date, setDate] = useState(defaultDate); const [time, setTime] = useState("18:00");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!options.length) return <p className="muted">כדי לשבץ צריך מתאמנת פעילה עם תוכנית משויכת. אפשר לשייך תוכנית מתוך עורך התוכניות.</p>;
  return (
    <form className="cal-form" aria-label="שיבוץ אימון" onSubmit={(e) => { e.preventDefault(); setMsg(null);
      start(async () => { const r = await scheduleWorkout({ assignmentId: opt!.assignmentId, workoutKey: key, date, time }); setMsg({ ok: r.ok, text: r.ok ? `שובץ: ${opt!.workouts.find((w) => w.key === key)?.name} ל${opt!.name}.` : r.message }); if (r.ok) router.refresh(); }); }}>
      <div className="field"><label htmlFor="sc-rel">מתאמנת</label>
        <select id="sc-rel" className="select" value={rel} onChange={(e) => { setRel(e.target.value); setKey(options.find((o) => o.relationshipId === e.target.value)?.workouts[0]?.key ?? ""); }}>
          {options.map((o) => <option key={o.relationshipId} value={o.relationshipId}>{o.name}</option>)}</select></div>
      <div className="field"><div className="cal-form__lh"><label htmlFor="sc-key">אימון</label>{opt && <span className="meta" id="sc-key-h">מתוך {opt.programName}</span>}</div>
        <select id="sc-key" className="select" value={key} onChange={(e) => setKey(e.target.value)} aria-describedby={opt ? "sc-key-h" : undefined}>{opt?.workouts.map((w) => <option key={w.key} value={w.key}>{w.name}</option>)}</select></div>
      <div className="field"><label htmlFor="sc-date">תאריך</label><input id="sc-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required /></div>
      <div className="field"><label htmlFor="sc-time">שעה</label><input id="sc-time" type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} required step={300} /></div>
      <button className="btn btn--primary" disabled={pending}><Icon name="calendar" />{pending ? "משבצת…" : "שיבוץ"}</button>
      {msg && <p className={`banner ${msg.ok ? "banner--ok" : "banner--urgent"} cal-form__msg`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
    </form>
  );
}
