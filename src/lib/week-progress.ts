import { addDaysIso, localDate } from "./dates";

// The one rule for what counts in a trainee's week. The home page, the program, the end of a workout and the progress page all use it.
export type WeekWorkout = { scheduled_at: Date | string; state: string; /** With Or, without a program. */ open: boolean; /** Or wrote down that it did not take place. */ missed: boolean };
/** `ends_on` is the first day after the freeze. */
export type FreezeDays = { starts_on: string; ends_on: string };
export type WeekProgress = { planned: number; done: number; partial: number; /** The days of the week inside a freeze. */ frozen: number };

export const isFrozen = (day: string, freezes: FreezeDays[]) => freezes.some((f) => f.starts_on <= day && day < f.ends_on);
export const weekDays = (start: string) => Array.from({ length: 7 }, (_, i) => addDaysIso(start, i));

/**
 * What was carried out always counts. What was not carried out counts as planned, except where that is not up to the trainee:
 * a cancelled workout (whoever cancelled it), a day inside a freeze, and a workout with Or that did not take place or that she has not written down yet.
 * A workout counts in the week in which it stands now, so moving one takes nothing off. Days without a workout are rest and never appear.
 */
export function weekProgress(workouts: WeekWorkout[], freezes: FreezeDays[], start: string, today: string): WeekProgress {
  const days = weekDays(start), week = { planned: 0, done: 0, partial: 0, frozen: days.filter((d) => isFrozen(d, freezes)).length };
  for (const w of workouts) {
    const day = localDate(w.scheduled_at);
    if (!days.includes(day)) continue;
    if (w.state === "completed") week.done++;
    else if (w.state === "partial") week.partial++;
    else if (w.state !== "in_progress" && (w.state !== "planned" || w.missed || isFrozen(day, freezes) || (w.open && day < today))) continue;
    week.planned++;
  }
  return week;
}

/** How high the sun stands, from 0 to 1. Part of a workout lifts it by half. */
export const sunHeight = ({ planned, done, partial }: Pick<WeekProgress, "planned" | "done" | "partial">) => planned ? (done + partial / 2) / planned : 0;

/** The same in words, beside every sun. `when`: a week that is over, the present one, or one that has not begun. */
export function weekText({ planned, done, partial, frozen }: WeekProgress, when: "past" | "now" | "future"): { title: string; note: string | null } {
  const note = partial === 1 ? "ועוד אימון אחד שבוצע חלקית" : partial ? `ועוד ${partial} אימונים שבוצעו חלקית` : null;
  if (!planned) return frozen ? { title: "הקפאה", note: "שבוע שלא נספר." } : { title: when === "past" ? "לא היו אימונים מתוכננים" : "אין אימונים מתוכננים", note: null };
  if (done === planned) return { title: planned === 1 ? "האימון של השבוע הושלם" : `כל ${planned} האימונים הושלמו`, note: null };
  if (done) return { title: `${done} מתוך ${planned} אימונים הושלמו`, note };
  if (partial) return { title: partial === 1 ? "אימון אחד בוצע חלקית" : `${partial} אימונים בוצעו חלקית`, note: planned > partial ? `מתוך ${planned} שתוכננו` : null };
  if (when === "past") return { title: "שבוע בלי אימונים שהושלמו", note: "אין צורך להשלים. ממשיכים מהאימון הבא." };
  return { title: planned === 1 ? "אימון אחד מתוכנן" : `${planned} אימונים מתוכננים`, note: null };
}

/** Days without a finished workout, after which the home page greets with "good to see you again". */
export const AWAY_DAYS = 14;
export const wasAway = (lastFinished: Date | string | null, today: string) => !!lastFinished && localDate(lastFinished) <= addDaysIso(today, -AWAY_DAYS);
