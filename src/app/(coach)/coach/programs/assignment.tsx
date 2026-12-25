"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useState, useTransition } from "react";
import { attempt } from "@/lib/attempt";
import { formatDate, workoutTime } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { endAssignment, loadEnding } from "./assignment-actions";
import "./assignment.css";

function Dates({ rows }: { rows: { id: string; name: string; at: string }[] }) {
  return <ul className="as-dates">{rows.map((w) => <li key={w.id}><b>{w.name}</b><span className="meta">{formatDate(w.at, { weekday: "short", day: "numeric", month: "numeric" })} · <bdi className="num">{workoutTime(w.at)}</bdi></span></li>)}</ul>;
}

export function EndAssignment({ id, program, client }: { id: string; program: string; client: string }) {
  const [open, setOpen] = useState(false);
  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <Dialog.Trigger asChild><button type="button" className="btn btn--sm btn--ghost">סיום<span className="sr-only"> {program} · {client}</span></button></Dialog.Trigger>
    <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content className="dialog stack" dir="rtl">
        <Dialog.Title>לסיים את <bdi>{program}</bdi>?</Dialog.Title>
        <Dialog.Description className="muted">התוכנית לא תהיה זמינה יותר ל<bdi>{client}</bdi>. מה שכבר בוצע נשאר בהיסטוריה.</Dialog.Description>
        <End id={id} close={() => setOpen(false)} />
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

function End({ id, close }: { id: string; close: () => void }) {
  const [planned, setPlanned] = useState<{ id: string; name: string; at: string }[] | null>(null);
  const [problem, setProblem] = useState("");
  const [pending, start] = useTransition();
  useEffect(() => {
    let live = true;
    void attempt(() => loadEnding(id)).then((r) => { if (!live) return; if (r.ok) setPlanned(r.data); else setProblem(r.message); });
    return () => { live = false; };
  }, [id]);
  return <>
    <div aria-live="polite">{!planned ? !problem && <p className="meta">בודקים מה עוד משובץ…</p> : !planned.length ? <p>אין אימונים משובצים מהתוכנית הזו.</p> :
      <div className="banner banner--warn"><Icon name="info" /><div className="stack-sm"><span>{planned.length === 1 ? "האימון הזה יבוטל:" : `${planned.length} האימונים האלה יבוטלו:`}</span><Dates rows={planned} /></div></div>}</div>
    {problem && <p className="banner banner--urgent" role="alert"><Icon name="alert" /><span>{problem}</span></p>}
    <div className="dialog-actions">
      <button type="button" className="btn btn--danger" disabled={pending || !planned} onClick={() => start(async () => {
        setProblem("");
        const r = await attempt(() => endAssignment(id));
        if (r.ok) close(); else setProblem(r.message);
      })}>{pending ? "מסיימת…" : "סיום התוכנית"}</button>
      <button type="button" className="btn btn--ghost" onClick={close}>להשאיר</button>
    </div>
  </>;
}
