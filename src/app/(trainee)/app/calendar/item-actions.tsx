"use client";
import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { attempt } from "@/lib/attempt";
import { traineeCancel as cancelWorkout, traineeMove as moveWorkout, traineeOptions, type Options } from "./actions";

export function ItemActions({ id, revision, label, date, time, withOr }: { id: string; revision: number; label: string; date: string; time: string; withOr: boolean }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [open, setOpen] = useState(false); const [d, setD] = useState(date); const [t, setT] = useState(time);
  const [options, setOptions] = useState<Options | null>(null), [failed, setFailed] = useState<string | null>(null), wanted = useRef("");
  const [err, setErr] = useState<string | null>(null);
  const [confirmation,ask]=useState<"move"|"cancel"|null>(null);
  const load=async(day:string,hour=t)=>{
    wanted.current=day; setFailed(null);
    const result=await attempt(()=>traineeOptions(id,day||null));
    if(wanted.current!==day) return; // another day was chosen meanwhile
    if(!result.ok) return setFailed(result.message);
    setOptions(result.data);
    if(result.data.kind==="coach"&&!result.data.times.includes(hour)) setT("");
  };
  const show=(value:boolean)=>{
    if(pending) return;
    setOpen(value);ask(null);setErr(null);
    if(value) {setOptions(null);setD(date);setT(time);void load(date,time);}
  };
  const run=(action:"move"|"cancel",confirmed=false)=>start(async()=>{
    setErr(null);
    try {
      const result=action==="move"?await moveWorkout(id,revision,d,t||null,confirmed):await cancelWorkout(id,revision,confirmed);
      if(result.ok) {setOpen(false);ask(null);router.refresh();return;}
      ask(result.code==="late_credit_confirmation_required"?action:null);
      setErr(result.message);
      if(result.code!=="late_credit_confirmation_required") void load(d);
    } catch {
      ask(null);
      setErr("לא התקבל אישור לשינוי. יש לבדוק בלוח השנה אם הפעולה נשמרה.");
      router.refresh();
    }
  });
  const coach=options?.kind==="coach", locked=pending||!!confirmation;
  return (
    <Dialog.Root open={open} onOpenChange={show}>
      <Dialog.Trigger asChild><button className="btn btn--sm btn--quiet">הזזה או ביטול</button></Dialog.Trigger>
      <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" dir="rtl">
          <Dialog.Title>{label}</Dialog.Title>
          <Dialog.Description className="muted">{withOr ? "מועד חדש ממתין לאישור של אור, ועד אז השעה שמורה לך. על ביטול נשלחת הודעה לאור." : "אור תראה את השינוי."}</Dialog.Description>
          {!options ? <div className="stack" style={{ marginTop: 16 }}>{failed ? <><p className="banner banner--urgent" role="alert">{failed}</p><button type="button" className="btn btn--quiet" onClick={()=>void load(d)}>ניסיון נוסף</button></> : <p className="muted" role="status">טוען…</p>}</div>
          : <div className="stack" style={{ marginTop: 16 }}>
            {options.move ? <p className="banner banner--info">{options.move}</p> : <>
              <ul className="bk-rules">{options.lines.map(line=><li key={line}>{line}</li>)}</ul>
              <div className="bk-when"><div className="field"><label htmlFor={`mv-d-${id}`}>תאריך</label><input id={`mv-d-${id}`} type="date" required disabled={locked} className="input" value={d} onChange={(e) => {setD(e.target.value);setErr(null);if(coach&&e.target.value) void load(e.target.value);}} /></div>
                <div className="field"><label htmlFor={`mv-t-${id}`}>{coach ? "שעה" : "שעה (לא חובה)"}</label>{coach
                  ? <select id={`mv-t-${id}`} required disabled={locked} className="select num" value={t} aria-describedby={options.day?`mv-n-${id}`:undefined} onChange={(e) => {setT(e.target.value);setErr(null);}}><option value="">{options.times.length?"בחירה":"אין שעה פנויה"}</option>{options.times.map(x=><option key={x}>{x}</option>)}</select>
                  : <input id={`mv-t-${id}`} type="time" disabled={locked} className="input" value={t} step={300} onChange={(e) => {setT(e.target.value);setErr(null);}} />}</div></div>
              {options.day && <p className="banner banner--info" id={`mv-n-${id}`} role="status">{options.day}</p>}
              {failed && <p className="banner banner--urgent" role="alert">{failed}</p>}
            </>}
            {options.cancel && options.cancel!==options.move && <p className="banner banner--info">{options.cancel}</p>}
            {err && <p className="banner banner--urgent" role="alert">{err}</p>}
          </div>}
          <div className="dialog-actions">
            {confirmation ? <>
              <button className="btn btn--danger" disabled={pending} onClick={()=>run(confirmation,true)}>
                {confirmation==="cancel"?"אישור ביטול וניכוי מפגש":"אישור הזזה וניכוי מפגש"}
              </button>
              <button className="btn btn--quiet" disabled={pending} onClick={()=>{ask(null);setErr(null);}}>חזרה ללא שינוי</button>
            </> : options && <>
              {!options.move && <button className="btn btn--primary" disabled={pending} data-needs={!d||(coach&&!options.times.length)?`mv-d-${id}`:coach&&!t?`mv-t-${id}`:undefined} onClick={()=>run("move")}>{pending ? "שומר…" : "הזזה למועד החדש"}</button>}
              {!options.cancel && <button className="btn btn--danger" disabled={pending} onClick={()=>run("cancel")}>ביטול האימון</button>}
              {(options.move||options.cancel) && <Link className="btn btn--quiet" href="/app/messages">לכתוב לאור</Link>}
            </>}
            <Dialog.Close asChild><button disabled={pending} className="btn btn--ghost">סגירה</button></Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
