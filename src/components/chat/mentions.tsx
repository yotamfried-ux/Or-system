"use client";
import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { attempt } from "@/lib/attempt";
import { formatDate, workoutTime } from "@/lib/dates";
import { ExerciseDemo } from "@/components/exercise-demo";
import { Icon } from "@/components/ui/icons";
import { mentionOptions } from "./actions";

export type Mention = { kind: "exercise" | "workout"; id: string; title: string; at?: string | null; demo?: string | null; instructions?: string | null };
export const maxMentions = 10;
const when = (at: string) => `${formatDate(at, { weekday: "short", day: "numeric", month: "numeric" })} · ${workoutTime(at)}`;
const same = (a: Mention, b: Mention) => a.kind === b.kind && a.id === b.id;

/** What a message points to. A workout opens its own page; an exercise opens its explanation here. */
export function MentionList({ items, workoutHref }: { items: Mention[]; workoutHref: (id: string) => string }) {
  return (
    <span className="chat__refs">{items.map((x) => x.kind === "workout"
      ? <Link key={x.id} className="chat__ref" href={workoutHref(x.id)}><Icon name="calendar" size={16} /><span>{x.title}{x.at && <small className="num"> {when(x.at)}</small>}</span></Link>
      : <Dialog.Root key={x.id}>
          <Dialog.Trigger asChild><button type="button" className="chat__ref"><Icon name="dumbbell" size={16} /><span>{x.title}</span></button></Dialog.Trigger>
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

/** Chooses workouts and exercises of this conversation only. The list is loaded when the window opens. */
export function MentionPicker({ relationshipId, chosen, onChange, disabled }: { relationshipId: string; chosen: Mention[]; onChange: (items: Mention[]) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<Mention[] | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [pending, start] = useTransition();
  const search = useRef<HTMLInputElement>(null);
  function load() {
    setError("");
    start(async () => {
      const r = await attempt(() => mentionOptions(relationshipId));
      if (r.ok) setOptions(r.data); else setError(r.message);
    });
  }
  const find = q.trim().toLowerCase();
  const shown = (options ?? []).filter((x) => !find || x.title.toLowerCase().includes(find));
  const full = chosen.length >= maxMentions;
  const group = (kind: Mention["kind"], title: string) => {
    const rows = shown.filter((x) => x.kind === kind);
    return rows.length > 0 && <fieldset className="chat__pick"><legend>{title}</legend>{rows.map((x) => {
      const on = chosen.some((c) => same(c, x));
      return <label key={x.id}><input type="checkbox" checked={on} disabled={!on && full}
        onChange={() => onChange(on ? chosen.filter((c) => !same(c, x)) : [...chosen, x])} /><span>{x.title}{x.at && <small className="meta num"> {when(x.at)}</small>}</span></label>;
    })}</fieldset>;
  };
  return (
    <Dialog.Root open={open} onOpenChange={(next) => { setOpen(next); if (next) { setQ(""); load(); } }}>
      <Dialog.Trigger asChild><button type="button" className="chat__attach" disabled={disabled} aria-label="צירוף אימון או תרגיל"><Icon name="plus" /></button></Dialog.Trigger>
      <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" dir="rtl" onOpenAutoFocus={(e) => { e.preventDefault(); search.current?.focus(); }}>
          <Dialog.Title>צירוף אימון או תרגיל</Dialog.Title>
          <Dialog.Description className="muted">הבחירה תופיע בהודעה כקישור.</Dialog.Description>
          <div className="field" style={{ marginTop: 12 }}><label htmlFor="mention-q">חיפוש</label><input ref={search} id="mention-q" className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" /></div>
          <div className="chat__picks" tabIndex={0} role="group" aria-label="אימונים ותרגילים">
            {pending && !options ? <p role="status">טוענים…</p> : error ? <p role="alert">{error} <button type="button" className="btn btn--sm btn--quiet" onClick={load}>ניסיון נוסף</button></p> : <>
              {group("workout", "אימונים")}{group("exercise", "תרגילים")}
              {shown.length === 0 && <p className="muted" role="status">{find ? "לא נמצאו אימון או תרגיל בשם הזה." : "אין עדיין אימונים או תרגילים לצירוף."}</p>}
            </>}
          </div>
          {full && <p className="meta" role="status">אפשר לצרף עד {maxMentions} בהודעה.</p>}
          <div className="dialog-actions"><Dialog.Close asChild><button type="button" className="btn btn--primary">{chosen.length ? `אישור · ${chosen.length} נבחרו` : "סגירה"}</button></Dialog.Close></div>
        </Dialog.Content></Dialog.Portal>
    </Dialog.Root>
  );
}
