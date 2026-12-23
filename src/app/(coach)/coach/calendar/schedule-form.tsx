"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { scheduleWorkout } from "./actions";
import { Icon } from "@/components/ui/icons";

export type Option = { relationshipId: string; name: string; assignmentId: string; programName: string; workouts: { key: string; name: string }[] };

export function ScheduleForm({ options, defaultRel, defaultDate }: { options: Option[]; defaultRel?: string; defaultDate: string }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [assignment, setAssignment] = useState(
    (defaultRel ? options.find(o => o.relationshipId === defaultRel) : options[0])?.assignmentId ?? ""
  );
  const opt = options.find(o => o.assignmentId === assignment);
  const [requestId,setRequestId] = useState(() => crypto.randomUUID());
  const [key, setKey] = useState(opt?.workouts[0]?.key ?? "");
  const [date, setDate] = useState(defaultDate); const [time, setTime] = useState("18:00"); const [weeks, setWeeks] = useState(1);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!options.length) return <p className="muted">כדי לשבץ צריך מתאמנת פעילה עם תוכנית משויכת. אפשר לשייך תוכנית מתוך עורך התוכניות.</p>;
  return (
    <form className="cal-form" aria-label="שיבוץ אימון" onSubmit={(e) => { e.preventDefault(); setMsg(null);
      if (pending || !opt || !key) return;
      start(async () => {
        try {
          const result = await scheduleWorkout({ requestId, assignmentId: opt.assignmentId, workoutKey: key, date, time, weeks });
          if (!result.ok) return setMsg({ok:false,text:result.message});
          const name = opt.workouts.find(w => w.key === key)?.name;
          setMsg({ok:true,text:weeks === 1 ? `שובץ: ${name} ל${opt.name}.` : `שובצו ${weeks} אימונים: ${name} ל${opt.name}, פעם בשבוע באותו יום ובאותה שעה.`});
          setRequestId(crypto.randomUUID());
          router.refresh();
        } catch {
          setMsg({ok:false,text:"לא התקבל אישור מהשרת. אפשר לנסות שוב עם אותם פרטים."});
        }
      });
    }}>
      <div className="field"><label htmlFor="sc-rel">מתאמנת ותוכנית</label>
        <select id="sc-rel" className="select" disabled={pending} required value={opt?.assignmentId ?? ""} onChange={(e) => {
          setAssignment(e.target.value);
          setKey(options.find(o => o.assignmentId === e.target.value)?.workouts[0]?.key ?? "");
          setMsg(null);
        }}>
          <option value="" disabled>בחירת מתאמנת ותוכנית</option>
          {options.map(o => <option key={o.assignmentId} value={o.assignmentId}>{o.name} · {o.programName}</option>)}
        </select></div>
      <div className="field"><div className="cal-form__lh"><label htmlFor="sc-key">אימון</label>{opt && <span className="meta" id="sc-key-h">מתוך {opt.programName}</span>}</div>
        <select id="sc-key" disabled={pending} className="select" value={key} onChange={(e) => setKey(e.target.value)} aria-describedby={opt ? "sc-key-h" : undefined}>{opt?.workouts.map((w) => <option key={w.key} value={w.key}>{w.name}</option>)}</select></div>
      <div className="field"><label htmlFor="sc-date">תאריך</label><input id="sc-date" type="date" className="input" disabled={pending} value={date} onChange={(e) => setDate(e.target.value)} required /></div>
      <div className="field"><label htmlFor="sc-time">שעה</label><input id="sc-time" type="time" className="input" disabled={pending} value={time} onChange={(e) => setTime(e.target.value)} required step={300} /></div>
      <div className="field"><label htmlFor="sc-rep">חזרה</label>
        <select id="sc-rep" className="select" disabled={pending} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
          <option value={1}>פעם אחת</option>
          {[2, 4, 6, 8, 12].map((n) => <option key={n} value={n}>כל שבוע, {n} שבועות</option>)}
        </select></div>
      <button className="btn btn--primary" disabled={pending || !opt || !key}><Icon name="calendar" />{pending ? "משבצת…" : "שיבוץ"}</button>
      {msg && <p className={`banner ${msg.ok ? "banner--ok" : "banner--urgent"} cal-form__msg`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
    </form>
  );
}
