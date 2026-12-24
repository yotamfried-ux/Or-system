"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { traineeCancel as cancelWorkout, traineeMove as moveWorkout } from "./actions";

export function ItemActions({ id, revision, label, date, time }: { id: string; revision: number; label: string; date: string; time: string }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [open, setOpen] = useState(false); const [d, setD] = useState(date); const [t, setT] = useState(time);
  const [err, setErr] = useState<string | null>(null);
  const [confirmation,ask]=useState<"move"|"cancel"|null>(null);
  const run=(action:"move"|"cancel",confirmed=false)=>start(async()=>{
    setErr(null);
    try {
      const result=action==="move"?await moveWorkout(id,revision,d,t,confirmed):await cancelWorkout(id,revision,confirmed);
      if(result.ok) {setOpen(false);ask(null);router.refresh();return;}
      ask(result.code==="late_credit_confirmation_required"?action:null);
      setErr(result.message);
    } catch {
      ask(null);
      setErr("לא התקבל אישור לשינוי. יש לבדוק בלוח השנה אם הפעולה נשמרה.");
      router.refresh();
    }
  });
  return (
    <Dialog.Root open={open} onOpenChange={value=>{if(!pending){setOpen(value);ask(null);setErr(null);}}}>
      <Dialog.Trigger asChild><button className="btn btn--sm btn--quiet">הזזה או ביטול</button></Dialog.Trigger>
      <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" dir="rtl">
          <Dialog.Title>{label}</Dialog.Title>
          <Dialog.Description className="muted">אפשר להזיז או לבטל לפי מדיניות הסטודיו. אור תראה את השינוי.</Dialog.Description>
          <div className="stack" style={{ marginTop: 16 }}>
            <div className="row"><div className="field"><label htmlFor={`mv-d-${id}`}>תאריך</label><input id={`mv-d-${id}`} type="date" disabled={pending||!!confirmation} className="input" value={d} onChange={(e) => setD(e.target.value)} /></div>
              <div className="field"><label htmlFor={`mv-t-${id}`}>שעה</label><input id={`mv-t-${id}`} type="time" disabled={pending||!!confirmation} className="input" value={t} step={300} onChange={(e) => setT(e.target.value)} /></div></div>
            {err && <p className="banner banner--urgent" role="alert">{err}</p>}
          </div>
          <div className="dialog-actions">
            {confirmation ? <>
              <button className="btn btn--danger" disabled={pending} onClick={()=>run(confirmation,true)}>
                {confirmation==="cancel"?"אישור ביטול וניכוי מפגש":"אישור הזזה וניכוי מפגש"}
              </button>
              <button className="btn btn--quiet" disabled={pending} onClick={()=>{ask(null);setErr(null);}}>חזרה ללא שינוי</button>
            </> : <>
              <button className="btn btn--primary" disabled={pending} data-needs={!d?`mv-d-${id}`:!t?`mv-t-${id}`:undefined} onClick={()=>run("move")}>{pending ? "שומר…" : "הזזה למועד החדש"}</button>
              <button className="btn btn--danger" disabled={pending} onClick={()=>run("cancel")}>ביטול האימון</button>
            </>}
            <Dialog.Close asChild><button disabled={pending} className="btn btn--ghost">סגירה</button></Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
