export const cadences = ["monthly", "fortnightly", "weekly"] as const;
type Entry = { date: string; hour: string; cadence: (typeof cadences)[number]; enabled: boolean };

/** Reads a follow-up schedule form, or names the field that cannot be accepted. */
export function followupEntry(form: FormData): Entry | { ok: false; field: string; text: string } {
  const text = (name: string) => String(form.get(name) ?? "");
  const date = text("date"), hour = text("hour"), cadence = cadences.find((c) => c === text("cadence"));
  const day = Date.parse(date + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== date || date < "2000-01-01" || date > "2100-12-31") {
    return { ok: false, field: "date", text: "התאריך לא מתאים. בחרו יום בין שנת 2000 לשנת 2100" };
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hour)) return { ok: false, field: "hour", text: "צריך לבחור שעה" };
  if (!cadence) return { ok: false, field: "cadence", text: "צריך לבחור תדירות" };
  return { date, hour, cadence, enabled: form.has("enabled") };
}
