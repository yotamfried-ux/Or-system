"use client";
import { attempt } from "@/lib/attempt";
import * as Dialog from "@radix-ui/react-dialog";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Icon } from "@/components/ui/icons";
import type { ActionResult } from "@/lib/rpc";
import { cancelGroup, createGroup, enrollGroup, moveGroup, removeFromGroup } from "./actions";
import type { Option } from "./schedule-form";

const Problem = ({ text }: { text: string }) => text ? <p className="banner banner--urgent" role="alert">{text}</p> : null;

export function CreateGroup({ defaultDate }: { defaultDate: string }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [open, setOpen] = useState(false); const [requestId, setRequestId] = useState("");
  const [label, setLabel] = useState(""); const [date, setDate] = useState(defaultDate); const [time, setTime] = useState("18:00");
  const [problem, setProblem] = useState("");
  return <Dialog.Root open={open} onOpenChange={(next) => { if (next) { setRequestId(crypto.randomUUID()); setProblem(""); } setOpen(next); }}>
    <Dialog.Trigger asChild><button type="button" className="btn btn--sm btn--quiet"><Icon name="users" size={16} />אימון קבוצתי</button></Dialog.Trigger>
    <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content className="dialog" dir="rtl">
        <Dialog.Title>אימון קבוצתי חדש</Dialog.Title>
        <Dialog.Description className="muted">קובעים מועד, ואז מוסיפים משתתפות. כל אחת מבצעת אימון מהתוכנית שלה.</Dialog.Description>
        <form className="stack" style={{ marginTop: 16 }} aria-label="אימון קבוצתי חדש" onSubmit={(e) => { e.preventDefault(); if (pending) return; setProblem("");
          start(async () => {
            const r = await attempt(() => createGroup({ requestId, label, date, time }));
            if (!r.ok) return setProblem(r.message);
            setOpen(false); setLabel("");
            router.push(`/coach/calendar?w=${date}&group=${r.data.id}#group`);
          }); }}>
          <div className="field"><label htmlFor="gr-label">שם האימון</label><input id="gr-label" className="input" required maxLength={160} value={label} onChange={(e) => setLabel(e.target.value)} disabled={pending} /></div>
          <div className="row"><div className="field"><label htmlFor="gr-date">תאריך</label><input id="gr-date" type="date" className="input" required value={date} onChange={(e) => setDate(e.target.value)} disabled={pending} /></div>
            <div className="field"><label htmlFor="gr-time">שעה</label><input id="gr-time" type="time" className="input" required step={300} value={time} onChange={(e) => setTime(e.target.value)} disabled={pending} /></div></div>
          <Problem text={problem} />
          <div className="dialog-actions" style={{ marginTop: 0 }}><button className="btn btn--primary" disabled={pending}>{pending ? "קובעת…" : "קביעת האימון"}</button>
            <Dialog.Close asChild><button type="button" className="btn btn--ghost">סגירה</button></Dialog.Close></div>
        </form>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

export function EnrollGroup({ groupId, options }: { groupId: string; options: Option[] }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [assignment, setAssignment] = useState(""); const [key, setKey] = useState("");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [msg, setMsg] = useState<{ text: string; ok?: boolean; duplicate?: boolean } | null>(null);
  const option = options.find((o) => o.assignmentId === assignment);
  const add = (force = false) => { if (pending || !option) return; setMsg(null);
    start(async () => {
      const r = await attempt(() => enrollGroup({ requestId, groupId, assignmentId: option.assignmentId, workoutKey: key, force }));
      if (!r.ok) return setMsg({ text: r.message, duplicate: r.code === "duplicate" });
      setMsg({ ok: true, text: `${option.name} נוספה לאימון.` });
      setAssignment(""); setKey(""); setRequestId(crypto.randomUUID());
      router.refresh();
    }); };
  return <form className="cal-form cal-form--group" aria-label="הוספת משתתפת" onSubmit={(e) => { e.preventDefault(); add(); }}>
    <div className="field"><label htmlFor="gr-who">מתאמנת ותוכנית</label><select id="gr-who" className="select" required disabled={pending} value={option ? assignment : ""} onChange={(e) => {
      setAssignment(e.target.value); setMsg(null); setKey(options.find((o) => o.assignmentId === e.target.value)?.workouts[0]?.key ?? ""); }}>
      <option value="">בחירת מתאמנת</option>{options.map((o) => <option key={o.assignmentId} value={o.assignmentId}>{o.name} · {o.programName}</option>)}</select></div>
    <div className="field"><label htmlFor="gr-key">אימון</label><select id="gr-key" className="select" required disabled={pending} value={key} onChange={(e) => { setKey(e.target.value); setMsg(null); }}>
      {!option && <option value="">קודם בוחרים מתאמנת</option>}{option?.workouts.map((w) => <option key={w.key} value={w.key}>{w.name}</option>)}</select></div>
    <button className="btn btn--primary" disabled={pending}><Icon name="plus" />{pending ? "מוסיפה…" : "הוספה"}</button>
    {msg && <div className={`banner ${msg.ok ? "banner--ok" : msg.duplicate ? "banner--warn" : "banner--urgent"} cal-form__msg`} role={msg.ok ? "status" : "alert"}><div className="stack-sm"><span>{msg.text}</span>
      {msg.duplicate && <span className="row"><button type="button" className="btn btn--sm btn--quiet" onClick={() => add(true)}>לשבץ בכל זאת</button><button type="button" className="btn btn--sm btn--ghost" onClick={() => setMsg(null)}>לא לשבץ</button></span>}</div></div>}
  </form>;
}

/** A question before something other people will notice. */
function Ask({ trigger, title, text, confirm, danger, run, children }: {
  trigger: React.ReactNode; title: string; text: string; confirm: string; danger?: boolean; run: () => Promise<ActionResult<{ id: string }>>; children?: React.ReactNode;
}) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [open, setOpen] = useState(false); const [problem, setProblem] = useState("");
  return <Dialog.Root open={open} onOpenChange={(next) => { setProblem(""); setOpen(next); }}>
    <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
    <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content className="dialog" dir="rtl">
        <Dialog.Title>{title}</Dialog.Title><Dialog.Description className="muted">{text}</Dialog.Description>
        <form className="stack" style={{ marginTop: 16 }} onSubmit={(e) => { e.preventDefault(); if (pending) return; setProblem(""); start(async () => {
          const r = await attempt(run);
          if (r.ok) { setOpen(false); router.refresh(); } else setProblem(r.message);
        }); }}>
          {children}<Problem text={problem} />
          <div className="dialog-actions" style={{ marginTop: 0 }}><button className={`btn ${danger ? "btn--danger" : "btn--primary"}`} disabled={pending}>{pending ? "רגע…" : confirm}</button>
            <Dialog.Close asChild><button type="button" className="btn btn--ghost">להשאיר כמו שזה</button></Dialog.Close></div>
        </form>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

export function RemoveFromGroup({ groupId, calendarId, name }: { groupId: string; calendarId: string; name: string }) {
  return <Ask trigger={<button type="button" className="btn btn--sm btn--ghost">הסרה<span className="sr-only"> · {name}</span></button>}
    title={`להסיר את ${name} מהאימון?`} text="האימון שלה במועד הזה יבוטל. אפשר להוסיף אותה שוב." confirm="הסרה" danger run={() => removeFromGroup(groupId, calendarId)} />;
}

export function GroupActions({ id, revision, label, date, time, participants }: { id: string; revision: number; label: string; date: string; time: string; participants: number }) {
  const [d, setD] = useState(date); const [t, setT] = useState(time);
  const everyone = participants === 0 ? "" : participants === 1 ? " גם האימון של המשתתפת" : ` גם האימונים של ${participants} המשתתפות`;
  return <div className="row">
    <Ask trigger={<button type="button" className="btn btn--sm btn--quiet" onClick={() => { setD(date); setT(time); }}>הזזה</button>} title={`הזזת ${label}`} text={everyone ? `למועד החדש יעברו${everyone}.` : "עוד אין משתתפות באימון."} confirm="הזזה למועד החדש" run={() => moveGroup(id, revision, d, t)}>
      <div className="row"><div className="field"><label htmlFor="gm-date">תאריך</label><input id="gm-date" type="date" className="input" required value={d} onChange={(e) => setD(e.target.value)} /></div>
        <div className="field"><label htmlFor="gm-time">שעה</label><input id="gm-time" type="time" className="input" required step={300} value={t} onChange={(e) => setT(e.target.value)} /></div></div></Ask>
    <Ask trigger={<button type="button" className="btn btn--sm btn--ghost">ביטול האימון הקבוצתי</button>} title={`לבטל את ${label}?`} text={everyone ? `יבוטלו${everyone}. אי אפשר להחזיר אימון קבוצתי שבוטל.` : "אי אפשר להחזיר אימון קבוצתי שבוטל."} confirm="כן, לבטל" danger run={() => cancelGroup(id, revision)} />
  </div>;
}
