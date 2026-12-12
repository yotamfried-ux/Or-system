/** Check-in cadence helpers (pure; usable from tests and client code). */
export const cadenceLabel = { weekly: "שבועי", fortnightly: "דו־שבועי", monthly: "חודשי" } as const;
export const followUpCadence = (c: keyof typeof cadenceLabel) => cadenceLabel[c];

/** First occurrence of the cadence on or after `today` (YYYY-MM-DD), counted from the schedule's anchor date. */
export function nextOccurrence(anchor: string, cadence: keyof typeof cadenceLabel, today: string): string {
  const d = new Date(anchor + "T12:00:00Z"); const t = new Date(today + "T12:00:00Z");
  if (d >= t) return anchor;
  if (cadence === "monthly") {
    const day = d.getUTCDate(); let months = (t.getUTCFullYear() - d.getUTCFullYear()) * 12 + t.getUTCMonth() - d.getUTCMonth();
    const at = (n: number) => { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1, 12)); const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0, 12)).getUTCDate(); x.setUTCDate(Math.min(day, last)); return x; };
    if (at(months) < t) months++;
    return at(months).toISOString().slice(0, 10);
  }
  const step = cadence === "weekly" ? 7 : 14; const days = Math.round((t.getTime() - d.getTime()) / 86400000);
  const k = Math.ceil(days / step); const x = new Date(d.getTime() + k * step * 86400000);
  return x.toISOString().slice(0, 10);
}
