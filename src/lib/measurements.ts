/** Measurement reminders (Or's feedback): weight weekly, circumferences monthly. One plan for every tier until Or sets per-plan rules. */
export const MEASUREMENT_PLAN = { weight: { everyDays: 7, label: "משקל", cadence: "פעם בשבוע" }, circumferences: { everyDays: 30, label: "היקפים", cadence: "פעם בחודש" } } as const;
export type MeasurementKind = keyof typeof MEASUREMENT_PLAN;
export type MeasurementRow = { measured_on: string; weight_kg: number | string | null; circumferences_cm: unknown };
export type MeasurementDue = { kind: MeasurementKind; label: string; cadence: string; last: string | null; daysSince: number | null; dueOn: string; due: boolean };

const days = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86_400_000);
const plus = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);

export function measurementsDue(rows: MeasurementRow[], today: string): MeasurementDue[] {
  const lastOf = (pick: (r: MeasurementRow) => boolean) => rows.filter(pick).map((r) => r.measured_on).sort().at(-1) ?? null;
  const last = {
    weight: lastOf((r) => r.weight_kg !== null && r.weight_kg !== undefined),
    circumferences: lastOf((r) => !!r.circumferences_cm && typeof r.circumferences_cm === "object" && Object.keys(r.circumferences_cm as object).length > 0),
  };
  return (Object.keys(MEASUREMENT_PLAN) as MeasurementKind[]).map((kind) => {
    const p = MEASUREMENT_PLAN[kind]; const l = last[kind];
    const since = l ? days(l, today) : null; const dueOn = l ? plus(l, p.everyDays) : today;
    return { kind, label: p.label, cadence: p.cadence, last: l, daysSince: since, dueOn, due: since === null || since >= p.everyDays };
  });
}
