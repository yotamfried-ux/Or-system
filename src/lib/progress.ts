import { monthName } from "./business-report";
import { addDaysIso } from "./dates";
import { numberText, type Known } from "./measurements";

// What changed, for the trainee's progress page. The words are neutral: nobody told the application whether up or down is the aim.

/** One row of or_private.strength_months. */
export type StrengthMonth = { exercise_id: string; name: string; month: string; heaviest: number; workouts: number; last_on: string; last_weight: number };
export type Strength = { id: string; name: string; /** The heaviest weight of the latest workout. */ weight: number; on: string; workouts: number; earlier: { month: string; weight: number } | null };

const monthsBefore = (month: string, n: number) => { const [y, m] = month.split("-").map(Number); return new Date(Date.UTC(y, m - 1 - n, 1)).toISOString().slice(0, 10); };

/**
 * Each exercise: its latest workout against the heaviest weight of an earlier month. The month is the first one of the two before the
 * latest workout in which the exercise was done. After a longer break it is the last month before it. Those that can be compared stand first.
 */
export function strengthOf(rows: StrengthMonth[]): Strength[] {
  const byExercise = Map.groupBy(rows, (r) => r.exercise_id);
  return [...byExercise.values()].map((months) => {
    const { exercise_id: id, name, last_on: on, last_weight: weight } = months[0], now = on.slice(0, 7) + "-01";
    const earlier = months.filter((m) => m.month < now).sort((a, b) => a.month.localeCompare(b.month));
    const near = earlier.find((m) => m.month >= monthsBefore(now, 2)) ?? earlier.at(-1);
    return { id, name, weight, on, workouts: months.reduce((n, m) => n + m.workouts, 0), earlier: near ? { month: near.month, weight: near.heaviest } : null };
  }).sort((a, b) => Number(!a.earlier) - Number(!b.earlier) || b.on.localeCompare(a.on) || b.workouts - a.workouts || a.name.localeCompare(b.name, "he"));
}

/** "אוקטובר", or "אוקטובר 2025" when it is not this year. */
export const monthText = (month: string, today: string) => monthName(month) + (month.slice(0, 4) === today.slice(0, 4) ? "" : ` ${month.slice(0, 4)}`);
/** "26.9", or "26.9.2025" when it is not this year. */
export const dayText = (iso: string, today: string) => { const [y, m, d] = iso.split("-").map(Number); return `${d}.${m}` + (iso.slice(0, 4) === today.slice(0, 4) ? "" : `.${y}`); };

export const strengthText = (s: Strength, today: string) => s.earlier
  ? s.earlier.weight === s.weight ? `כמו ב${monthText(s.earlier.month, today)}` : `ב${monthText(s.earlier.month, today)} היה ${numberText(s.earlier.weight)}`
  : s.workouts === 1 ? `האימון הראשון עם התרגיל, ${dayText(s.on, today)}` : `${s.workouts} אימונים עד עכשיו`;

/** Where a comparison of the last three months begins: the first value in them, or the last one before them. Oldest first in, null for a single value. */
export function comparedWith(points: Known[]): Known | null {
  const last = points.at(-1);
  if (!last || points.length < 2) return null;
  const from = addDaysIso(last.date, -92), before = points.slice(0, -1);
  return before.find((p) => p.date >= from) ?? before.at(-1)!;
}

export const AVERAGED = 4;
/** Each value replaced by the average of it and the three before it, so that one day does not decide how the line looks. */
export const averaged = (points: Known[]): Known[] => points.map((p, i) => {
  const near = points.slice(Math.max(0, i - AVERAGED + 1), i + 1);
  return { date: p.date, value: near.reduce((sum, x) => sum + x.value, 0) / near.length };
});
