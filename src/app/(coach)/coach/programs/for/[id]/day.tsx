"use client";
import { useRef, useState } from "react";
import { Icon } from "@/components/ui/icons";
import { afterLetter, daysText, MAX_SETS, measureOf, numeric, typedRange, weekdays, wrongField, type ExerciseRx, type Group, type SetRx, type Workout } from "@/lib/programs/model";
import { withCount } from "@/lib/programs/edit";
import type { Choice } from "@/server/programs";
import { Thumb } from "./picker";

export type Actions = {
  name: (value: string) => void; day: (day: number) => void; show: (exercise: string) => void; copy: () => void; remove: () => void; pick: () => void;
  move: (from: number, to: number) => void; menu: (exercise: string) => void; more: (exercise: string) => void; split: (group: number) => void;
  sets: (exercise: string, change: (sets: SetRx[]) => SetRx[]) => void;
};
const CopyIcon = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="8.5" y="8.5" width="11" height="11" rx="2.5" /><path d="M15.5 5.5a1 1 0 0 0-1-1h-9a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1" /></svg>;
export const rowName = (g: Group) => g.exercises.length === 2 ? "סופר סט, מבצעים ברצף" : g.exercises.length === 3 ? "שלושה ברצף" : `${g.exercises.length} תרגילים ברצף`;

export function Day({ w, current, only, library, usual, act }: { w: Workout; current: boolean; only: boolean; library: Map<string, Choice>; usual: string; act: Actions }) {
  const list = useRef<HTMLDivElement>(null);
  /** Drag by the handle. The menu and the arrow keys do the same without dragging. */
  function drag(e: React.PointerEvent<HTMLButtonElement>, from: number) {
    if (e.button > 0 || !list.current) return;
    const grip = e.currentTarget, blocks = [...list.current.children] as HTMLElement[], me = blocks[from], start = e.pageY, gap = me.offsetHeight + 12;
    const middle = blocks.map((b) => { const r = b.getBoundingClientRect(); return r.top + r.height / 2 + scrollY; });
    let to = from;
    grip.setPointerCapture(e.pointerId);
    me.classList.add("is-dragged");
    const move = (m: PointerEvent) => {
      const by = m.pageY - start;
      me.style.transform = `translateY(${by}px)`;
      const edge = middle[from] + by + Math.sign(by) * (gap - 12) / 2;
      to = middle.filter((v, i) => i !== from && v < edge).length;
      blocks.forEach((b, i) => { if (b !== me) b.style.transform = i < from && i >= to ? `translateY(${gap}px)` : i > from && i <= to ? `translateY(${-gap}px)` : ""; });
    };
    const end = (m: PointerEvent) => {
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", end);
      grip.removeEventListener("pointercancel", end);
      me.classList.remove("is-dragged");
      for (const b of blocks) b.style.transform = "";
      if (m.type === "pointerup") act.move(from, to);
      grip.focus({ preventScroll: true });
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", end);
    grip.addEventListener("pointercancel", end);
  }
  const grip = (g: Group, i: number, name: string) => <button type="button" className="pp-grip" data-k={`g-${g.uid}`} aria-label={`שינוי המקום של ${name}. אפשר גם עם החצים למעלה ולמטה`}
    onPointerDown={(e) => drag(e, i)} onKeyDown={(e) => { if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return; e.preventDefault(); act.move(i, i + (e.key === "ArrowUp" ? -1 : 1)); }}>
    <Icon name="menu" size={18} /></button>;

  return <section className={`pp-day ${current ? "is-current" : ""}`} id={`day-${w.uid}`} aria-label={`אימון ${w.key}`}>
    <div className="pp-day__h">
      <label className="pp-day__n"><span className={afterLetter(w.name, w.key) === null ? "" : "sr-only"}>אימון <bdi>{w.key}</bdi></span><span className="pp-grow" data-text={`${w.name || "שם האימון"} `}><textarea rows={1} value={w.name} maxLength={160} placeholder="שם האימון" onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} onChange={(e) => act.name(e.target.value.replace(/\s*\n\s*/g, " "))} /></span></label>
      <button type="button" className="pp-icb" aria-label={`שכפול אימון ${w.key}`} title="שכפול האימון" onClick={act.copy}><CopyIcon /></button>
      <button type="button" className="pp-icb" aria-label={`מחיקת אימון ${w.key}`} title={only ? "אימון יחיד: המחיקה מרוקנת אותו" : "מחיקת האימון"} onClick={act.remove}><Icon name="trash" size={20} /></button>
    </div>
    <fieldset className="pp-days"><legend>יום קבוע בשבוע</legend><div>{weekdays.map(([short, long], d) =>
      <button type="button" key={d} aria-pressed={!!w.days?.includes(d)} aria-label={`יום ${short} (${long}), אימון ${w.key}`} onClick={() => act.day(d)}>{short}</button>)}</div>
      <p className="meta" aria-live="polite">{w.days?.length ? `כל שבוע, ${daysText(w.days)}. עושים לבד, ומופיע ביומן האונליין.` : "לאימון שעושים לבד. אימון פרונטלי משבצים ביומן."}</p></fieldset>
    {w.groups.length ? <div className="pp-blocks" ref={list}>{w.groups.map((g, i) => { const row = g.exercises.length > 1;
      return <div key={g.uid} className={`pp-block ${row ? "is-row" : ""}`}>
        {row && <div className="pp-block__h">{grip(g, i, "הרצף")}<span>{rowName(g)}</span><button type="button" className="pp-link" onClick={() => act.split(i)}>פירוק</button></div>}
        {g.exercises.map((e) => <Exercise key={e.uid} e={e} drop={g.type === "drop_set"} info={library.get(e.exercise_id)} act={act} handle={row ? undefined : grip(g, i, e.name)} />)}
      </div>; })}</div>
      : <div className="pp-none"><Icon name="dumbbell" size={28} /><b>עוד אין תרגילים</b><span>הם נכנסים עם {usual}, לפי הקבוע שלך.</span></div>}
    <button type="button" className="btn btn--quiet pp-add" data-k={`add-${w.uid}`} onClick={act.pick} aria-label={`הוספת תרגילים לאימון ${w.key}`}><Icon name="plus" />הוספת תרגילים</button>
  </section>;
}

const said = (sets: SetRx[], write: (s: SetRx) => unknown) => sets.map((s) => String(write(s) ?? "")).join(", ");
/** What fits in the cell. A long list becomes its lowest and highest; the whole list is in the button's name and one tap away. */
const short = (value: string) => {
  const n = value.match(/\d+/g)?.map(Number) ?? [];
  return value.length <= 10 || !n.length ? value : `${Math.min(...n)}–${Math.max(...n)}`;
};

/** Effort in its narrow cell: the lowest and the highest, or a word when some set has none. */
const effort = (sets: SetRx[]) => {
  const n = sets.map((s) => numeric(s.rpe));
  return n.every((x): x is number => x !== null && Number.isFinite(x)) ? `${Math.min(...n)}–${Math.max(...n)}` : "שונה";
};
const typed = (v: SetRx[keyof SetRx]) => String(v ?? "").trim();

function Exercise({ e, drop, info, act, handle }: { e: ExerciseRx; drop: boolean; info?: Choice; act: Actions; handle?: React.ReactNode }) {
  const s = e.sets[0], by = measureOf(s), found = e.sets.map(wrongField).find(Boolean);
  // "1" on the way to "12" is not a mistake yet.
  const [half, setHalf] = useState(false), wrong = half && found?.[0] === "reps_max" ? undefined : found?.[0], why = `why-${e.uid}`;
  const all = (change: Partial<SetRx>) => act.sets(e.uid, (sets) => sets.map((x) => ({ ...x, ...change })));
  const field = (key: "reps" | "reps_max" | "seconds" | "rest_seconds", label: string) => <input inputMode="numeric" maxLength={12} value={String(s[key] ?? "")} data-f={key} aria-label={`${label}, ${e.name}`}
    aria-invalid={wrong === key || undefined} placeholder={key === "reps_max" ? "עד" : undefined} aria-describedby={wrong === key ? why : undefined} onFocus={(ev) => ev.target.select()} onBlur={() => setHalf(false)} onChange={(ev) => {
      const text = ev.target.value, found = key === "reps" || key === "reps_max" ? typedRange(text) : null, range = key === "reps_max" && !found?.reps_max ? null : found;
      if (key === "reps_max") setHalf(/^\d*$/.test(text));
      if (range?.reps_max === "") {
        // The line of a range leads on to its second field.
        all({ reps: range.reps });
        ev.target.closest(".pp-range")?.querySelector<HTMLInputElement>("[data-f=reps_max]")?.focus();
      } else if (range) all({ reps: range.reps, reps_max: range.reps_max });
      else all({ [key]: key === "reps_max" && !text.trim() ? undefined : text });
    }} />;
  const amounts = !e.sets.every((x) => measureOf(x) === by && String(x.reps) === String(s.reps) && String(x.reps_max) === String(s.reps_max) && String(x.seconds) === String(s.seconds));
  const rests = !e.sets.every((x) => String(x.rest_seconds) === String(s.rest_seconds));
  const differ = (key: "rpe" | "rir") => !e.sets.every((x) => typed(x[key]) === typed(s[key]));
  const unit = by === "seconds" ? "שניות" : "חזרות", oneNote = e.sets.every((x) => (x.notes ?? "") === (s.notes ?? ""));
  const extra = [info?.archived && "התרגיל בארכיון", drop && "דרופ-סט, מורידים משקל בין הסטים",
    amounts || rests || differ("rir") ? "יש הבדלים בין הסטים" : typed(s.rir) && `להשאיר ${s.rir} חזרות ברזרבה`].filter(Boolean).join(" · ");
  const open = (label: string, value: string, bad: boolean, seen = short(value)) => <button type="button" className={bad ? "is-bad" : ""} onClick={() => act.more(e.uid)} aria-label={`${label} ${seen}, בכל סט, ${e.name}: ${value}`}><span>{label}</span>{" "}<b dir="ltr">{seen}</b></button>;
  return <div className="pp-ex" id={`ex-${e.uid}`}>
    <div className={`pp-ex__t ${handle ? "" : "is-in"}`}>{handle}<button type="button" className="pp-open" data-k={`o-${e.uid}`} aria-label={`פתיחת התרגיל ${e.name}`} onClick={() => act.show(e.uid)}><Thumb of={info} /><b><bdi>{e.name}</bdi></b></button>
      <button type="button" className="pp-icb pp-dots" data-k={`m-${e.uid}`} aria-label={`עוד אפשרויות, ${e.name}`} onClick={() => act.menu(e.uid)}><Icon name="more" size={22} /></button></div>
    <div className="pp-nums">
      <Count sets={e.sets.length} name={e.name} change={(n) => act.sets(e.uid, (sets) => withCount(sets, n))} />
      {amounts ? open(unit, said(e.sets, (x) => x.seconds ?? (x.reps_max === undefined ? x.reps : `${x.reps}–${x.reps_max}`)), wrong === "reps" || wrong === "reps_max" || wrong === "seconds")
        : by === "seconds" ? <label><span>{unit}</span>{field(by, unit)}</label>
        : <div className={`pp-range ${by === "reps" ? "is-one" : ""}`} role="group" aria-label={`חזרות או טווח חזרות, ${e.name}`}><span>חזרות</span><div dir="ltr">{field("reps", by === "range" ? "חזרות, מ־" : "חזרות")}<i aria-hidden="true">–</i>{field("reps_max", "חזרות, עד")}</div></div>}
      {rests ? open("מנוחה, שנ׳", said(e.sets, (x) => x.rest_seconds), wrong === "rest_seconds") : <label><span>מנוחה, שנ׳</span>{field("rest_seconds", "מנוחה בשניות")}</label>}
      {differ("rpe") ? open("RPE", said(e.sets, (x) => typed(x.rpe) || "אין"), wrong === "rpe", effort(e.sets))
        : <label><span>RPE</span><input inputMode="decimal" maxLength={12} value={String(s.rpe ?? "")} data-f="rpe" aria-label={`RPE, מאמץ מ־1 עד 10, לא חובה, ${e.name}`} aria-invalid={wrong === "rpe" || undefined} aria-describedby={wrong === "rpe" ? why : undefined}
          onFocus={(ev) => ev.target.select()} onChange={(ev) => all({ rpe: ev.target.value })} /></label>}
    </div>
    {wrong && wrong !== "notes" && <p className="pp-error" id={why}>{found![1]}</p>}
    {oneNote ? <textarea className="pp-say" rows={1} maxLength={2000} value={s.notes ?? ""} placeholder="הערה לתרגיל" aria-label={`הערה, ${e.name}`} data-f="notes" onChange={(ev) => all({ notes: ev.target.value })} />
      : <button type="button" className="pp-say" onClick={() => act.more(e.uid)}>הערה אחרת בכל סט</button>}
    {extra && <p className="pp-note">{extra}</p>}
  </div>;
}

const allowed = (text: string) => /^\s*\d+\s*$/.test(text) && Number(text) >= 1 && Number(text) <= MAX_SETS;
/** The number of sets. An empty or impossible number goes back to what there is, so that no set is lost by a slip. */
function Count({ sets, name, change }: { sets: number; name: string; change: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  return <label><span>סטים</span><input inputMode="numeric" maxLength={12} value={text ?? String(sets)} data-f="sets" aria-label={`סטים, ${name}`} onFocus={(e) => e.target.select()} aria-invalid={!!text?.trim() && !allowed(text) || undefined} onBlur={() => setText(null)}
    onChange={(e) => { setText(e.target.value); if (allowed(e.target.value)) change(Number(e.target.value)); }} /></label>;
}
