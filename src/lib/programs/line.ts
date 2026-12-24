import type { SetRx } from "./model";

const text = (v: SetRx[keyof SetRx]) => String(v ?? "").trim();
const keys: (keyof SetRx)[] = ["reps", "rest_seconds", "rpe", "rir", "notes"];
export const isUniform = (sets: SetRx[]) => sets.every((s) => keys.every((k) => text(s[k]) === text(sets[0][k])));

function span(sets: SetRx[], key: keyof SetRx) {
  const values = [...new Set(sets.map((s) => text(s[key])))];
  if (values.length === 1) return values[0];
  const n = values.map(Number);
  return values.every(Boolean) && n.every(Number.isFinite) ? `${Math.min(...n)}–${Math.max(...n)}` : "שונה בין הסטים";
}

/** "4 סטים · 8 חזרות · 120 שנ׳ מנוחה". Sets that differ show their range, never one of them as if it were all. */
export function prescriptionLine(sets: SetRx[]) {
  const parts = [sets.length === 1 ? "סט אחד" : `${sets.length} סטים`];
  const add = (key: keyof SetRx, write: (v: string) => string) => { const v = span(sets, key); if (v) parts.push(write(v)); };
  add("reps", (v) => `${v} חזרות`);
  add("rest_seconds", (v) => `${v} שנ׳ מנוחה`);
  add("rpe", (v) => `RPE ${v}`);
  add("rir", (v) => `RIR ${v}`);
  if (sets.some((s) => text(s.notes))) parts.push("יש הערה");
  return parts.join(" · ");
}
