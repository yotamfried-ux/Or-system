"use client";
import * as Popover from "@radix-ui/react-popover";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icons";
import { ageOn, localDate } from "@/lib/dates";
import { daysIn, finished, isoDay, parsed, shown, typed } from "@/lib/birth-date";
import "./birth-date.css";

const months = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
const weekdays = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];
const long = new Intl.DateTimeFormat("he-IL", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** A birth date is known by heart, so typing comes first: 15061995 is enough. The picker goes year, month, day instead
 *  of paging a calendar back month by month. `value` is an ISO date, or the unfinished text as it was typed. */
export function BirthDate({ id, value, onChange, required }: { id: string; value: string; onChange: (value: string) => void; required?: boolean }) {
  const today = localDate(new Date());
  const [text, setText] = useState(shown(value));
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const picked = useRef(false);
  const iso = parsed(text);
  const complete = text.length === 10;
  const age = iso ? ageOn(iso, today) : null;
  const wrong = complete && (age === null || age > 130);

  const put = (next: string) => { setText(next); onChange(parsed(next) ?? next); };
  // The required-field note listens for typing. A date that was picked has to clear it as well.
  useEffect(() => {
    if (!picked.current) return;
    picked.current = false;
    input.current?.dispatchEvent(new Event("input", { bubbles: true }));
  }, [text]);

  return (
    <div className="field bd">
      <label htmlFor={id}>תאריך לידה</label>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Anchor asChild>
          <div className="bd__box">
            <input ref={input} id={id} className="input bd__input" type="text" inputMode="numeric" autoComplete="bday" required={required}
              placeholder="יום / חודש / שנה" value={text} aria-describedby={`${id}-help`} aria-invalid={wrong || undefined}
              onChange={(e) => {
                const { value: raw, selectionStart } = e.target;
                // A correction in the middle is left alone, so that the cursor does not jump.
                put(selectionStart !== null && selectionStart < raw.length ? raw : typed(raw, raw.length < text.length));
              }}
              onBlur={() => { const next = finished(typed(text, true), Number(today.slice(0, 4))); if (next !== text) put(next); }} />
            <Popover.Trigger asChild>
              <button type="button" className="bd__open" aria-label="בחירת תאריך לידה מלוח"><Icon name="calendar" /></button>
            </Popover.Trigger>
          </div>
        </Popover.Anchor>
        <Popover.Portal>
          <Popover.Content className="bd__pop" dir="rtl" align="start" sideOffset={8} collisionPadding={12} aria-label="בחירת תאריך לידה"
            onOpenAutoFocus={(e) => { e.preventDefault(); }}>
            <Picker value={iso} today={today} onPick={(day) => { picked.current = true; put(shown(day)); setOpen(false); }} />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <span id={`${id}-help`} className={wrong ? "error" : "hint"} aria-live="polite">
        {wrong ? "אין תאריך כזה. כדאי לבדוק את היום, החודש והשנה." : iso ? <>{long.format(new Date(iso))} · גיל {age}</> : "אפשר להקליד ברצף, למשל 15061995"}
      </span>
    </div>
  );
}

type Step = "year" | "month" | "day";
function Picker({ value, today, onPick }: { value: string | null; today: string; onPick: (iso: string) => void }) {
  const [thisYear, thisMonth, thisDay] = today.split("-").map(Number);
  const [step, setStep] = useState<Step>("year");
  const [year, setYear] = useState(value ? Number(value.slice(0, 4)) : null);
  const [month, setMonth] = useState(value ? Number(value.slice(5, 7)) : null);
  const day = value && year === Number(value.slice(0, 4)) && month === Number(value.slice(5, 7)) ? Number(value.slice(8)) : null;
  const years = Array.from({ length: 101 }, (_, i) => thisYear - i);
  const lead = year && month ? new Date(Date.UTC(year, month - 1, 1)).getUTCDay() : 0;

  return (
    <div className="bd__picker">
      <div className="bd__steps">
        <button type="button" aria-current={step === "year" ? "step" : undefined} onClick={() => setStep("year")}>{year ?? "שנה"}</button>
        <button type="button" aria-current={step === "month" ? "step" : undefined} disabled={!year} onClick={() => setStep("month")}>{month ? months[month - 1] : "חודש"}</button>
        <button type="button" aria-current={step === "day" ? "step" : undefined} disabled={!year || !month} onClick={() => setStep("day")}>{day ?? "יום"}</button>
      </div>
      {step === "year" && <Cells key="year" label="שנת לידה" columns={4} className="bd__years" current={year} start={thisYear - 30}
        items={years.map((y) => ({ value: y, text: String(y) }))} onPick={(y) => { setYear(y); setStep("month"); }} />}
      {step === "month" && <Cells key="month" label="חודש לידה" columns={3} current={month} start={1}
        items={months.map((text, i) => ({ value: i + 1, text, off: year === thisYear && i + 1 > thisMonth }))} onPick={(m) => { setMonth(m); setStep("day"); }} />}
      {step === "day" && year && month && <>
        <div className="bd__week" aria-hidden="true">{weekdays.map((d) => <span key={d}>{d}</span>)}</div>
        <Cells key="day" label="יום לידה" columns={7} lead={lead} className="bd__days" current={day} start={1}
          items={Array.from({ length: daysIn(year, month) }, (_, i) => ({ value: i + 1, text: String(i + 1), name: `${i + 1} ב${months[month - 1]} ${year}`, off: year === thisYear && month === thisMonth && i + 1 > thisDay }))}
          onPick={(d) => onPick(isoDay(year, month, d))} />
      </>}
    </div>
  );
}

/** A grid of choices: one stop for Tab, arrows inside it, and the likely one already in view. */
function Cells({ label, items, columns, lead = 0, current, start, className = "", onPick }: {
  label: string; items: { value: number; text: string; name?: string; off?: boolean }[]; columns: number; lead?: number;
  current: number | null; start: number; className?: string; onPick: (value: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const home = Math.max(0, items.findIndex((x) => x.value === (current ?? start)));
  const [at, setAt] = useState(home);
  useEffect(() => {
    const cell = box.current?.querySelectorAll<HTMLElement>("button")[home];
    if (!cell || !box.current) return;
    box.current.scrollTop = cell.offsetTop - box.current.clientHeight / 2 + cell.offsetHeight / 2;
    cell.focus({ preventScroll: true });
  }, [home]);
  const move = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: 1, ArrowRight: -1, ArrowDown: columns, ArrowUp: -columns, Home: -at, End: items.length - 1 - at }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    const to = at + step;
    if (to < 0 || to >= items.length || items[to].off) return;
    setAt(to);
    box.current?.querySelectorAll<HTMLElement>("button")[to]?.focus();
  };
  return (
    <div ref={box} role="group" aria-label={label} className={`bd__cells ${className}`} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }} onKeyDown={move}>
      {items.map((x, i) => (
        <button key={x.value} type="button" tabIndex={i === at ? 0 : -1} aria-label={x.name} aria-pressed={x.value === current} disabled={x.off}
          style={i === 0 && lead ? { gridColumnStart: lead + 1 } : undefined} onFocus={() => setAt(i)} onClick={() => onPick(x.value)}>{x.text}</button>
      ))}
    </div>
  );
}
