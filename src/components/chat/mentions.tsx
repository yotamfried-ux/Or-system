"use client";
import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { attempt } from "@/lib/attempt";
import { formatDate, workoutTime } from "@/lib/dates";
import { ExerciseDemo } from "@/components/exercise-demo";
import { Icon } from "@/components/ui/icons";
import { mentionOptions } from "./actions";

/** `text` is what a trainee wrote about the exercise in the title. */
export type Mention = { kind: "exercise" | "workout" | "note"; id: string; title: string; at?: string | null; demo?: string | null; instructions?: string | null; text?: string | null };
export const maxMentions = 10;
const when = (at: string) => `${formatDate(at, { weekday: "short", day: "numeric", month: "numeric" })} · ${workoutTime(at)}`;
const day = (at: string) => formatDate(at, { day: "numeric", month: "numeric" });
const same = (a: Mention, b: Mention) => a.kind === b.kind && a.id === b.id;

const icons = { workout: "calendar", exercise: "dumbbell", note: "chat" } as const;
/** What the attachment is, in the picker, above the message being written, and inside a message. */
export function MentionText({ x }: { x: Mention }) {
  return <><Icon name={icons[x.kind]} size={16} /><span>{x.kind === "note" && <small>הערה על התרגיל </small>}{x.title}{x.at && <small className="num"> {x.kind === "note" ? day(x.at) : when(x.at)}</small>}
    {x.kind === "note" && <q className="chat__said">{x.text}</q>}</span></>;
}

/** What a message points to. A workout opens its own page; an exercise opens its explanation here; a note is read in place. */
export function MentionList({ items, workoutHref }: { items: Mention[]; workoutHref: (id: string) => string }) {
  return (
    <span className="chat__refs">{items.map((x) => x.kind === "note" ? <span key={x.id} className="chat__ref chat__ref--note"><MentionText x={x} /></span> : x.kind === "workout"
      ? <Link key={x.id} className="chat__ref" href={workoutHref(x.id)}><MentionText x={x} /></Link>
      : <Dialog.Root key={x.id}>
          <Dialog.Trigger asChild><button type="button" className="chat__ref"><MentionText x={x} /></button></Dialog.Trigger>
          <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
            <Dialog.Content className="dialog" dir="rtl" aria-describedby={undefined}>
              <Dialog.Title>{x.title}</Dialog.Title>
              {x.demo && <ExerciseDemo slug={x.demo} name={x.title} />}
              <p className="chat__how">{x.instructions || "אין עדיין הסבר כתוב לתרגיל הזה."}</p>
              <div className="dialog-actions"><Dialog.Close asChild><button className="btn btn--quiet">סגירה</button></Dialog.Close></div>
            </Dialog.Content></Dialog.Portal>
        </Dialog.Root>)}</span>
  );
}

const KINDS = [["note", "הערות"], ["workout", "אימונים"], ["exercise", "תרגילים"]] as const;

/** One press attaches and returns to the message. Workouts, exercises and notes of this conversation only, loaded when the window opens. */
export function MentionPicker({ relationshipId, chosen, onChange, disabled }: { relationshipId: string; chosen: Mention[]; onChange: (items: Mention[]) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<Mention[] | null>(null);
  const [part, setPart] = useState<Mention["kind"] | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [pending, start] = useTransition();
  // The window itself takes the focus: a focused search box would open the keyboard over the list.
  const attached = useRef(false), sheet = useRef<HTMLDivElement>(null);
  function load() {
    setError("");
    start(async () => {
      const r = await attempt(() => mentionOptions(relationshipId));
      if (r.ok) setOptions(r.data); else setError(r.message);
    });
  }
  const find = q.trim().toLowerCase(), all = options ?? [];
  const parts = KINDS.filter(([kind]) => all.some((x) => x.kind === kind));
  const current = part && parts.some(([k]) => k === part) ? part : parts[0]?.[0];
  // A search looks everywhere. Without one, one kind at a time.
  const shown = find ? all.filter((x) => `${x.title} ${x.text ?? ""}`.toLowerCase().includes(find)) : all.filter((x) => x.kind === current);
  const full = chosen.length >= maxMentions;
  return (
    <Dialog.Root open={open} onOpenChange={(next) => { setOpen(next); if (next) { attached.current = false; setQ(""); load(); } }}>
      <Dialog.Trigger asChild><button type="button" className="chat__attach" disabled={disabled} aria-label="צירוף אימון, תרגיל או הערה"><Icon name="plus" /></button></Dialog.Trigger>
      <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog dialog--sheet" dir="rtl" ref={sheet} tabIndex={-1} onOpenAutoFocus={(e) => { e.preventDefault(); sheet.current?.focus(); }} onCloseAutoFocus={(e) => { if (attached.current) { e.preventDefault(); document.getElementById("chat-body")?.focus(); } }}>
          <Dialog.Title>צירוף להודעה</Dialog.Title>
          <Dialog.Description className="muted">לחיצה אחת מצרפת וחוזרת להודעה.</Dialog.Description>
          <div className="field" style={{ marginTop: 12 }}><label htmlFor="mention-q">חיפוש</label><input id="mention-q" className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" /></div>
          {!find && parts.length > 1 && <div className="seg chat__kinds" role="group" aria-label="מה לצרף">{parts.map(([kind, label]) =>
            <button key={kind} type="button" aria-pressed={kind === current} onClick={() => setPart(kind)}>{label}</button>)}</div>}
          <div className="chat__picks" tabIndex={0} role="group" aria-label="מה אפשר לצרף">
            {pending && !options ? <p role="status">טוענים…</p> : error ? <p role="alert">{error} <button type="button" className="btn btn--sm btn--quiet" onClick={load}>ניסיון נוסף</button></p> : <>
              {shown.map((x) => { const on = chosen.some((c) => same(c, x));
                return <button key={x.kind + x.id} type="button" className="chat__opt" aria-pressed={on} disabled={!on && full}
                  onClick={() => { if (on) return onChange(chosen.filter((c) => !same(c, x))); onChange([...chosen, x]); attached.current = true; setOpen(false); }}><MentionText x={x} />{on && <Icon name="check" size={18} />}</button>; })}
              {shown.length === 0 && <p className="muted" role="status">{find ? "לא נמצא דבר בשם הזה." : "אין עדיין אימונים או תרגילים לצירוף."}</p>}
            </>}
          </div>
          {full && <p className="meta" role="status">אפשר לצרף עד {maxMentions} בהודעה.</p>}
          <div className="dialog-actions"><Dialog.Close asChild><button type="button" className="btn btn--quiet">סגירה</button></Dialog.Close></div>
        </Dialog.Content></Dialog.Portal>
    </Dialog.Root>
  );
}
