export type DoneSet = { weightKg: number | null; reps: number | null; seconds?: number | null };
/** What was saved for the same exercise before this workout: the last time, and the most ever. */
export type Before = { last: DoneSet[]; weight: number | null; reps: number | null; seconds: number | null };
export type Compared = { text: string; best: string | null };

const most = (all: (number | null | undefined)[]) => Math.max(0, ...all.map((n) => n ?? 0));
const round = (n: number) => Math.round(n * 100) / 100;
const kg = (n: number) => `${n} ק״ג`;
const repsText = (n: number) => n === 1 ? "חזרה אחת" : `${n} חזרות`;
const secondsText = (n: number) => n === 1 ? "שנייה אחת" : `${n} שניות`;

/** A weight above every one that was saved for this exercise. A first time is not a record. */
export const isHeaviest = (weightKg: number | null, before: number | null | undefined) => !!weightKg && !!before && weightKg > before;

/** One exercise of a finished workout beside the last time, from completed sets only. Null when none was completed. */
export function compare(now: DoneSet[], before: Before | null): Compared | null {
  if (!now.length) return null;
  const last = before?.last ?? [], weight = most(now.map((s) => s.weightKg));
  const line = (value: string, diff: number, more: (n: number) => string, was: string) =>
    diff > 0 ? `${value}, ${more(diff)} יותר מהפעם הקודמת` : diff < 0 ? `${value}. בפעם הקודמת ${was}` : `${value}, כמו בפעם הקודמת`;
  if (weight) {
    const was = most(last.map((s) => s.weightKg)), best = isHeaviest(weight, before?.weight) ? "הכי כבד שלך בתרגיל הזה" : null;
    if (!was) return { text: kg(weight), best };
    const top = (sets: DoneSet[], at: number) => most(sets.filter((s) => s.weightKg === at).map((s) => s.reps)), more = top(now, weight) - top(last, weight);
    if (was === weight && more > 0 && top(last, weight)) return { text: `${kg(weight)}, ${repsText(more)} יותר מהפעם הקודמת`, best };
    return { text: line(kg(weight), round(weight - was), (n) => `${n} ק״ג`, kg(was)), best };
  }
  const timed = now.some((s) => s.seconds != null), of = (s: DoneSet) => timed ? s.seconds : s.reps, say = timed ? secondsText : repsText;
  const top = most(now.map(of)), was = most(last.map(of)), record = timed ? before?.seconds : before?.reps;
  if (!top) return null;
  // Without a weight today, more repetitions are a record only for an exercise that is never done with one.
  const best = !!record && top > record && !before?.weight ? timed ? "הכי הרבה זמן שלך בתרגיל הזה" : "הכי הרבה חזרות שלך בתרגיל הזה" : null;
  return { text: was ? line(say(top), top - was, say, say(was)) : say(top), best };
}
