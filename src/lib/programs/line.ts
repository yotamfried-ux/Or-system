import { measureOf, type SetRx, type Typed } from "./model";

const text = (v: Typed | undefined | null) => String(v ?? "").trim();
const keys: (keyof SetRx)[] = ["reps", "reps_max", "seconds", "rest_seconds", "rpe", "rir", "notes"];
export const isUniform = (sets: SetRx[]) => sets.every((s) => keys.every((k) => text(s[k]) === text(sets[0][k])));

function span(values: string[]) {
  const all = [...new Set(values)];
  if (all.length === 1) return all[0];
  const n = all.map(Number);
  return all.every(Boolean) && n.every(Number.isFinite) ? `${Math.min(...n)}–${Math.max(...n)}` : "שונה בין הסטים";
}

/** "8 חזרות", "8–12 חזרות" or "30 שניות". */
export function amountLine(sets: SetRx[]) {
  const timed = sets.filter((s) => measureOf(s) === "seconds");
  if (timed.length === sets.length) return `${span(sets.map((s) => text(s.seconds)))} שניות`;
  if (timed.length) return "חזרות ושניות, שונה בין הסטים";
  const range = sets.some((s) => measureOf(s) === "range");
  return `${range ? span(sets.flatMap((s) => [text(s.reps), text(s.reps_max ?? s.reps)])) : span(sets.map((s) => text(s.reps)))} חזרות`;
}

/** "RPE 8" or "RPE 7–9". Nothing when Or wrote none. */
export const effortLine = (sets: SetRx[]) => { const v = span(sets.map((s) => text(s.rpe))); return v && `RPE ${v}`; };

/** "4 סטים · 8 חזרות · 120 שנ׳ מנוחה". Sets that differ show their range, never one of them as if it were all. */
export function prescriptionLine(sets: SetRx[]) {
  const parts = [sets.length === 1 ? "סט אחד" : `${sets.length} סטים`, amountLine(sets)];
  const add = (key: keyof SetRx, write: (v: string) => string) => { const v = span(sets.map((s) => text(s[key]))); if (v) parts.push(write(v)); };
  add("rest_seconds", (v) => `${v} שנ׳ מנוחה`);
  const effort = effortLine(sets); if (effort) parts.push(effort);
  add("rir", (v) => `RIR ${v}`);
  if (sets.some((s) => text(s.notes))) parts.push("יש הערה");
  return parts.join(" · ");
}
