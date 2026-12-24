"use client";
import { attempt } from "@/lib/attempt";
import * as Dialog from "@radix-ui/react-dialog";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cancelWorkout, moveWorkout } from "./actions";

export function ItemActions({ id, revision, label, date, time }: { id: string; revision: number; label: string; date: string; time: string }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [open, setOpen] = useState(false); const [d, setD] = useState(date); const [t, setT] = useState(time);
  const [err, setErr] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; message?: string }>) => start(async () => { setErr(null); const r = await attempt(() => fn()); if (r.ok) { setOpen(false); router.refresh(); } else setErr(r.message ?? "הפעולה לא הושלמה."); });
  return (
    <Dialog.Root open={open} onOpenChange={(next) => {
      // The trainee may have moved the workout since this page opened: start from where it is now.
      if (next) { setD(date); setT(time); setErr(null); }
      setOpen(next);
    }}>
      <Dialog.Trigger asChild><button className="btn btn--sm btn--quiet">שינוי</button></Dialog.Trigger>
      <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" dir="rtl">
          <Dialog.Title>{label}</Dialog.Title>
          <Dialog.Description className="muted">הזזה שומרת את אותו אימון במועד אחר. ביטול נשמר בהיסטוריה ואינו נמחק.</Dialog.Description>
          <div className="stack" style={{ marginTop: 16 }}>
            <div className="row"><div className="field"><label htmlFor={`mv-d-${id}`}>תאריך</label><input id={`mv-d-${id}`} type="date" className="input" value={d} onChange={(e) => setD(e.target.value)} /></div>
              <div className="field"><label htmlFor={`mv-t-${id}`}>שעה</label><input id={`mv-t-${id}`} type="time" className="input" value={t} step={300} onChange={(e) => setT(e.target.value)} /></div></div>
            {err && <p className="banner banner--urgent" role="alert">{err}</p>}
          </div>
          <div className="dialog-actions">
            <button className="btn btn--primary" disabled={pending} data-needs={!d?`mv-d-${id}`:!t?`mv-t-${id}`:undefined} onClick={() => run(() => moveWorkout(id, revision, d, t))}>{pending ? "שומרת…" : "הזזה למועד החדש"}</button>
            <button className="btn btn--danger" disabled={pending} onClick={() => run(() => cancelWorkout(id, revision))}>ביטול האימון</button>
            <Dialog.Close asChild><button className="btn btn--ghost">סגירה</button></Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
