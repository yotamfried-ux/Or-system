"use client";
import { attempt } from "@/lib/attempt";
import * as Dialog from "@radix-ui/react-dialog";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cancelWorkout, moveWorkout, type Scope } from "./actions";

const scopes: [Scope, string][] = [["one", "רק האימון הזה"], ["following", "האימון הזה והבאים"], ["all", "כל האימונים שנשארו"]];

export function ItemActions({ id, revision, label, date, time, series }: { id: string; revision: number; label: string; date: string; time: string; series: boolean }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [open, setOpen] = useState(false); const [d, setD] = useState(date); const [t, setT] = useState(time);
  const [scope, setScope] = useState<Scope>("one"); const [asking, setAsking] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; message?: string }>) => start(async () => { setErr(null); const r = await attempt(() => fn()); if (r.ok) { setOpen(false); router.refresh(); } else setErr(r.message ?? "הפעולה לא הושלמה."); });
  return (
    <Dialog.Root open={open} onOpenChange={(next) => {
      // The trainee may have moved the workout since this page opened: start from where it is now.
      if (next) { setD(date); setT(time); setErr(null); setScope("one"); setAsking(false); }
      setOpen(next);
    }}>
      <Dialog.Trigger asChild><button className="btn btn--sm btn--quiet">שינוי</button></Dialog.Trigger>
      <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" dir="rtl">
          <Dialog.Title>{label}</Dialog.Title>
          <Dialog.Description className="muted">הזזה שומרת את אותו אימון במועד אחר. ביטול נשמר בהיסטוריה ואינו נמחק.</Dialog.Description>
          <div className="stack" style={{ marginTop: 16 }}>
            {series && <fieldset className="field"><legend>האימון חוזר כל שבוע. על מה השינוי חל?</legend>
              <div className="choices">{scopes.map(([value, text]) => <label className="choice" key={value}><input type="radio" name={`mv-s-${id}`} checked={scope === value} onChange={() => { setScope(value); setAsking(false); }} /><span>{text}</span></label>)}</div>
              {scope !== "one" && <span className="hint">כולם יזוזו באותו מספר ימים, לשעה שנבחרה.</span>}</fieldset>}
            <div className="row"><div className="field"><label htmlFor={`mv-d-${id}`}>תאריך</label><input id={`mv-d-${id}`} type="date" className="input" value={d} onChange={(e) => setD(e.target.value)} /></div>
              <div className="field"><label htmlFor={`mv-t-${id}`}>שעה</label><input id={`mv-t-${id}`} type="time" className="input" value={t} step={300} onChange={(e) => setT(e.target.value)} /></div></div>
            {asking && <p className="banner banner--warn" role="alert"><span>{scope === "one" ? "לבטל את האימון הזה?" : scope === "following" ? "לבטל את האימון הזה ואת כל הבאים אחריו?" : "לבטל את כל האימונים שנשארו בסדרה?"} <bdi>{label}</bdi>, {Number(date.slice(8))}.{Number(date.slice(5, 7))} בשעה <bdi className="num">{time}</bdi>.</span></p>}
            {err && <p className="banner banner--urgent" role="alert">{err}</p>}
          </div>
          <div className="dialog-actions">
            {asking ? <>
              <button className="btn btn--danger" disabled={pending} onClick={() => run(() => cancelWorkout(id, revision, scope))}>{pending ? "מבטלת…" : "כן, לבטל"}</button>
              <button className="btn btn--ghost" disabled={pending} onClick={() => setAsking(false)}>להשאיר</button>
            </> : <>
              <button className="btn btn--primary" disabled={pending} data-needs={!d?`mv-d-${id}`:!t?`mv-t-${id}`:undefined} onClick={() => run(() => moveWorkout(id, revision, d, t, scope))}>{pending ? "שומרת…" : "הזזה למועד החדש"}</button>
              <button className="btn btn--danger" disabled={pending} onClick={() => { setErr(null); setAsking(true); }}>{scope === "one" ? "ביטול האימון" : "ביטול האימונים"}</button>
              <Dialog.Close asChild><button className="btn btn--ghost">סגירה</button></Dialog.Close>
            </>}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
