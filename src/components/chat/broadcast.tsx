"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useRef, useState, useTransition, useCallback } from "react";
import { SaidBar, type SaidText } from "@/components/ui/said";
import { useRouter } from "next/navigation";
import { attempt } from "@/lib/attempt";
import { Icon } from "@/components/ui/icons";
import { sendToMany } from "./actions";

type Person = { id: string; name: string };
const most = 60;

/** One text to several clients. Each gets it in her own conversation and cannot see who else did. */
export function BroadcastDialog({ people }: { people: Person[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [said, say] = useState<SaidText>(null), close = useCallback(() => say(null), []);
  if (people.length < 2) return null;
  return (<>
    <Dialog.Root open={open} onOpenChange={(next) => { setOpen(next); if (next) close(); }}>
      <Dialog.Trigger asChild><button className="btn btn--quiet"><Icon name="send" />הודעה לכמה לקוחות</button></Dialog.Trigger>
      <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" dir="rtl"
          // What was typed is not lost by a tap beside the window.
          onInteractOutside={(e) => e.preventDefault()}>
          <Compose people={people} done={(n) => { setOpen(false); say({ ok: true, text: `ההודעה נשלחה ל־${n} לקוחות, לכל אחת בשיחה שלה.` }); router.refresh(); }} />
        </Dialog.Content></Dialog.Portal>
    </Dialog.Root>
    <SaidBar said={said} close={close} />
  </>);
}

function Compose({ people, done }: { people: Person[]; done: (count: number) => void }) {
  const [text, setText] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [review, setReview] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  // The id belongs to the text. A repeated press, also with more people, never sends the same text twice to one person.
  const batch = useRef<{ id: string; text: string } | null>(null);
  const body = text.trim(), find = q.trim().toLowerCase();
  const shown = people.filter((p) => !find || p.name.toLowerCase().includes(find));
  const names = people.filter((p) => chosen.includes(p.id));
  function send() {
    setError("");
    if (batch.current?.text !== body) batch.current = { id: crypto.randomUUID(), text: body };
    const id = batch.current.id;
    start(async () => {
      const r = await attempt(() => sendToMany(id, chosen, body));
      if (r.ok) done(r.data); else setError(r.message);
    });
  }
  if (review) return (
    <div className="stack">
      <Dialog.Title>לשלוח ל־<bdi className="num">{names.length}</bdi> לקוחות?</Dialog.Title>
      <Dialog.Description className="muted">כל אחת תקבל הודעה פרטית בשיחה שלה, ולא תראה מי עוד קיבלה.</Dialog.Description>
      <ul className="chat__to" aria-label="מי תקבל">{names.map((p) => <li key={p.id} className="chip"><bdi>{p.name}</bdi></li>)}</ul>
      <blockquote className="chat__quote">{body}</blockquote>
      {error && <p className="banner banner--urgent" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="btn btn--primary" autoFocus disabled={pending} onClick={send}>{pending ? "שולחת…" : "שליחה"}</button>
        <button type="button" className="btn btn--quiet" disabled={pending} onClick={() => { setError(""); setReview(false); }}>חזרה לעריכה</button>
      </div>
    </div>
  );
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); setReview(true); }}>
      <Dialog.Title>הודעה לכמה לקוחות</Dialog.Title>
      <Dialog.Description className="muted">ההודעה תישלח לכל אחת בנפרד, בשיחה שלה כאן באפליקציה.</Dialog.Description>
      <div className="field"><label htmlFor="bc-body">ההודעה</label><textarea id="bc-body" className="textarea" rows={3} maxLength={4000} required value={text} onChange={(e) => setText(e.target.value)} /></div>
      <fieldset className="chat__pick" data-require-one=""><legend>למי לשלוח</legend>
        <input className="input" type="search" aria-label="חיפוש לקוחה לפי שם" placeholder="חיפוש לפי שם" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
        <div className="chat__picks" tabIndex={0} role="group" aria-label="לקוחות">
          {/* The chosen ones stay in the form while the search hides them. */}
          {people.map((p) => <label key={p.id} hidden={!shown.includes(p)}><input type="checkbox" checked={chosen.includes(p.id)} disabled={!chosen.includes(p.id) && chosen.length >= most}
            onChange={() => setChosen(chosen.includes(p.id) ? chosen.filter((x) => x !== p.id) : [...chosen, p.id])} /><span><bdi>{p.name}</bdi></span></label>)}
          {shown.length === 0 && <p className="muted" role="status">לא נמצאה לקוחה בשם הזה.</p>}
        </div>
      </fieldset>
      <p className="meta" role="status">{chosen.length ? <>נבחרו <bdi className="num">{chosen.length}</bdi></> : "עוד לא נבחרו לקוחות"}{chosen.length >= most && `. אפשר עד ${most} בכל שליחה`}</p>
      <div className="dialog-actions">
        <button className="btn btn--primary">המשך לאישור</button>
        <Dialog.Close asChild><button type="button" className="btn btn--quiet">ביטול</button></Dialog.Close>
      </div>
    </form>
  );
}
