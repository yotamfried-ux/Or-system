/** RPE in words: how many more repetitions there is strength for when the set ends. An estimate, so it says "about". */
export function effortText(rpe: number, seconds = false): string {
  if (seconds) return `מאמץ של ${rpe} מתוך 10`;
  if (rpe >= 10) return "בסוף הסט אין כוח לעוד חזרה";
  if (rpe < 5) return "קל, רחוק מהקצה";
  const left = rpe > 9 ? "חזרה אחת לכל היותר" : rpe === 9 ? "חזרה אחת בערך" : rpe > 8 ? "חזרה או שתיים"
    : rpe <= 6 ? "4 עד 6 חזרות" : Number.isInteger(rpe) ? `${10 - rpe} חזרות בערך` : `${10 - Math.ceil(rpe)} או ${10 - Math.floor(rpe)} חזרות`;
  return `בסוף הסט יש כוח לעוד ${left}`;
}

/** From the hardest down. `from` is included, and the row above begins where this one ends. */
export const SCALE = [
  { label: "10", from: 10, text: "אין כוח לעוד חזרה" },
  { label: "9", from: 9, text: "יש כוח לעוד חזרה אחת" },
  { label: "8", from: 8, text: "יש כוח לעוד 2 חזרות" },
  { label: "7", from: 7, text: "יש כוח לעוד 3 חזרות" },
  { label: "5–6", from: 5, text: "יש כוח לעוד 4 עד 6 חזרות" },
  { label: "1–4", from: 1, text: "קל, רחוק מהקצה" },
] as const;
export const rowOf = (rpe: number) => SCALE.find((r) => rpe >= r.from) ?? SCALE[SCALE.length - 1];

/** What is said once above the sets. `same`: every set has this effort, so nothing is repeated beside them. Null when Or wrote none. */
export function effortOf(sets: { rpe: number | null }[]): { label: string; values: number[]; same: boolean } | null {
  const values = [...new Set(sets.flatMap((s) => s.rpe ? [s.rpe] : []))].sort((a, b) => a - b);
  if (!values.length) return null;
  return { values, label: values.length > 1 ? `RPE ${values[0]}–${values[values.length - 1]}` : `RPE ${values[0]}`, same: values.length === 1 && sets.every((s) => s.rpe === values[0]) };
}
