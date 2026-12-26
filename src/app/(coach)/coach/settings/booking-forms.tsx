"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Icon } from "@/components/ui/icons";
import { useUndo } from "@/components/ui/undo-bar";
import { attempt } from "@/lib/attempt";
import { dayNames, LENGTHS_MAX, type BookingChange } from "@/lib/booking-rules";
import { lengthRange, lengthText, type Hours } from "@/lib/calendar";
import { returnBooking, saveBooking } from "./booking-actions";

/** Every change is saved at once and can be taken back. */
function useSave(current: string | null) {
  const router = useRouter(), undo = useUndo();
  const [pending, start] = useTransition(), [error, setError] = useState("");
  const save = (change: BookingChange, text: string, after?: () => void) => { if (pending) return; setError(""); start(async () => {
    const r = await attempt(() => saveBooking(current, change));
    if (!r.ok) { setError(r.message); if (r.code === "stale") router.refresh(); return; }
    after?.(); undo({ text, undo: () => returnBooking(r.data.id, r.data.before) }); router.refresh();
  }); };
  return { pending, error, save, clear: () => setError("") };
}
const Refused = ({ text }: { text: string }) => text ? <p className="banner banner--urgent" role="alert">{text}</p> : null;

type Option = { value: string; text: string; change: BookingChange };
/** One question, one press. */
export function Choice({ current, name, title, value, options, hint }: { current: string | null; name: string; title: string; value: string; options: Option[]; hint?: string }) {
  const { pending, error, save } = useSave(current);
  const [picked, setPicked] = useState<string | null>(null);
  const shown = pending && picked !== null ? picked : value;
  return <fieldset className="field" aria-busy={pending}><legend className="label">{title}</legend>
    <div className="choices">{options.map((o) => <label className="choice" key={o.value}><input type="radio" name={name} checked={shown === o.value} onChange={() => { if (o.value === value) return; setPicked(o.value); save(o.change, `${title}: ${o.text}`); }} /><span>{o.text}</span></label>)}</div>
    {hint && <span className="hint">{hint}</span>}<Refused text={error} /></fieldset>;
}

export function OldRule({ current, text, change }: { current: string | null; text: string; change: BookingChange }) {
  const { pending, error, save } = useSave(current);
  return <div className="stack-sm"><div className="bs-row"><span>{text}</span><button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={() => save(change, "הכלל הוסר")}>הסרה<span className="sr-only">: {text}</span></button></div><Refused text={error} /></div>;
}

const times = Array.from({ length: 49 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
const weekdays = ["0", "1", "2", "3", "4"];

/** `limited` is false until hours are first chosen. Until then every hour is allowed, so no day may read as closed. */
export function HoursEditor({ current, hours, limited }: { current: string | null; hours: Hours; limited: boolean }) {
  const { pending, error, save, clear } = useSave(current);
  const [open, setOpen] = useState<number | null>(null), [from, setFrom] = useState(""), [to, setTo] = useState("");
  const toggle = (i: number) => { setOpen(open === i ? null : i); setFrom(""); setTo(""); clear(); };
  const set = (next: Hours, text: string) => save({ type: "hours", hours: next }, text, () => { setFrom(""); setTo(""); });
  return <ul className="bs-week" aria-busy={pending}>{dayNames.map((day, i) => { const list = hours[i] ?? [], on = open === i;
    return <li key={day}>
      <button type="button" className="bs-day" aria-expanded={on} aria-controls={`bs-d${i}`} onClick={() => toggle(i)}><b>{day}</b>
        <span className={list.length ? "" : "muted"}>{list.length ? list.map(([a, b]) => <bdi className="num" key={a}>{a}–{b}</bdi>) : limited ? "סגור" : "כל שעה"}</span><Icon name={on ? "up" : "down"} size={18} /></button>
      {on && <div className="bs-edit" id={`bs-d${i}`}>
        {list.map(([a, b], j) => <div className="bs-row" key={a}><span>מ־<bdi className="num">{a}</bdi> עד <bdi className="num">{b}</bdi></span>
          <button type="button" className="btn btn--sm btn--ghost" disabled={pending} onClick={() => set({ ...hours, [i]: list.filter((_, x) => x !== j) }, `${day}: השעות הוסרו`)}>הסרה<span className="sr-only"> של {a} עד {b}</span></button></div>)}
        {list.length < 6 && <form className="bs-add" aria-label={`שעות ביום ${day}`} onSubmit={(e) => { e.preventDefault(); set({ ...hours, [i]: [...list, [from, to]] }, `${day}: מ־${from} עד ${to}`); }}>
          <div className="field"><label htmlFor={`bs-a${i}`}>משעה</label><select id={`bs-a${i}`} className="select num" required disabled={pending} value={from} onChange={(e) => { setFrom(e.target.value); clear(); }}><option value="">בחירה</option>{times.slice(0, -1).map((t) => <option key={t}>{t}</option>)}</select></div>
          <div className="field"><label htmlFor={`bs-b${i}`}>עד שעה</label><select id={`bs-b${i}`} className="select num" required disabled={pending} value={to} onChange={(e) => { setTo(e.target.value); clear(); }}><option value="">בחירה</option>{times.slice(1).map((t) => <option key={t}>{t}</option>)}</select></div>
          <button className="btn btn--quiet" disabled={pending}><Icon name="plus" size={18} />{pending ? "שומרת…" : "הוספה"}</button></form>}
        <Refused text={error} />
        {i < 5 && list.length > 0 && <button type="button" className="btn btn--sm btn--ghost bs-copy" disabled={pending} onClick={() => set({ ...hours, ...Object.fromEntries(weekdays.map((d) => [d, list])) }, `ראשון עד חמישי: כמו יום ${day}`)}>אותן שעות מראשון עד חמישי</button>}
      </div>}
    </li>; })}</ul>;
}
export function ClearHours({ current }: { current: string | null }) {
  const { pending, error, save } = useSave(current);
  return <div className="stack-sm"><button type="button" className="btn btn--sm btn--quiet bs-copy" disabled={pending} onClick={() => save({ type: "hours", hours: null }, "אין יותר הגבלת שעות")}>להסיר את הגבלת השעות</button><Refused text={error} /></div>;
}

/** The coach's own lengths: one of them is the usual one, and that one cannot be removed. */
export function LengthsEditor({ current, minutes, lengths }: { current: string | null; minutes: number; lengths: number[] }) {
  const { pending, error, save, clear } = useSave(current);
  const [add, setAdd] = useState("");
  const value = Number(add), known = lengths.includes(value);
  return <div className="stack" aria-busy={pending}>
    <ul className="bs-list">{lengths.map((m) => <li key={m}><div className="bs-row"><span>{lengthText(m)}</span><span className="row">
      {m === minutes ? <span className="chip chip--ok"><Icon name="check" size={16} />הרגיל</span> : <>
        <button type="button" className="btn btn--sm btn--ghost" disabled={pending} onClick={() => save({ type: "length", minutes: m }, `האורך הרגיל: ${lengthText(m)}`)}>לקבוע כרגיל<span className="sr-only">: {lengthText(m)}</span></button>
        <button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={() => save({ type: "lengths", lengths: lengths.filter((x) => x !== m) }, `${lengthText(m)}: הוסר מהרשימה`)}>הסרה<span className="sr-only">: {lengthText(m)}</span></button></>}</span></div></li>)}</ul>
    {lengths.length < LENGTHS_MAX ? <form className="bs-add bs-add--one" aria-label="אורך נוסף" onSubmit={(e) => { e.preventDefault(); if (!known) save({ type: "lengths", lengths: [...lengths, value] }, `${lengthText(value)}: נוסף לרשימה`, () => setAdd("")); }}>
      <div className="field"><label htmlFor="bs-len">אורך נוסף, בדקות</label><input id="bs-len" type="number" inputMode="numeric" className="input num" required min={lengthRange.min} max={lengthRange.max} disabled={pending} value={add} onChange={(e) => { setAdd(e.target.value); clear(); }} /></div>
      <button className="btn btn--quiet" disabled={pending || known}><Icon name="plus" size={18} />{pending ? "שומרת…" : "הוספה"}</button>
      <p className="hint" role="status">{known ? `${lengthText(value)} כבר ברשימה.` : ""}</p></form>
      : <p className="hint">יש כבר {LENGTHS_MAX} אורכים. כדי להוסיף אחד צריך להסיר אחר.</p>}
    <Refused text={error} /></div>;
}

export function CloseDays({ current, today }: { current: string | null; today: string }) {
  const { pending, error, save, clear } = useSave(current);
  const [from, setFrom] = useState(""), [to, setTo] = useState("");
  return <form className="stack" aria-label="סגירת ימים" onSubmit={(e) => { e.preventDefault(); save({ type: "close", from, to: to || from }, "הימים נסגרו", () => { setFrom(""); setTo(""); }); }}>
    <div className="bs-dates"><div className="field"><label htmlFor="cl-from">מתאריך</label><input id="cl-from" type="date" className="input" required min={today} disabled={pending} value={from} onChange={(e) => { setFrom(e.target.value); clear(); }} /></div>
      <div className="field"><label htmlFor="cl-to">עד תאריך, כולל</label><input id="cl-to" type="date" className="input" min={from || today} disabled={pending} value={to} aria-describedby="cl-h" onChange={(e) => { setTo(e.target.value); clear(); }} /></div></div>
    <p className="hint" id="cl-h">ליום אחד מספיק התאריך הראשון.</p>
    <Refused text={error} />
    <div><button className="btn btn--primary" disabled={pending}>{pending ? "סוגרת…" : "סגירת הימים"}</button></div>
  </form>;
}

/** One line: a closed range that opens again, or a holiday that can be closed. */
export function DaysRow({ current, title, text, from, to, closed }: { current: string | null; title?: string; text: string; from: string; to: string; closed: boolean }) {
  const { pending, error, save } = useSave(current), what = title ?? text;
  return <li className="stack-sm"><div className="bs-row"><span>{title && <><b>{title}</b><br /></>}<span className={title ? "meta" : ""}>{text}</span></span>
    <span className="row">{title && closed && <span className="chip chip--schedule">סגור</span>}
      <button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={() => save({ type: closed ? "open" : "close", from, to }, closed ? `${what}: פתוח` : `${what}: סגור`)}>{closed ? "פתיחה" : "סגירה"}<span className="sr-only">: {what}</span></button></span></div><Refused text={error} /></li>;
}
