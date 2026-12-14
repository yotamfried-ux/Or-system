/** Measurement reminders: defaults to 7-day weight and 30-day circumferences, with per-plan and per-trainee cadence overrides. */
export const MEASUREMENT_PLAN = {
  weight: { everyDays: 7, label: "משקל", cadence: "פעם בשבוע" },
  circumferences: { everyDays: 30, label: "היקפים", cadence: "פעם בחודש" },
} as const;

export type MeasurementKind = keyof typeof MEASUREMENT_PLAN;
export type MeasurementRow = { measured_on: string; weight_kg: number | string | null; circumferences_cm: unknown };
export type MeasurementDue = { kind: MeasurementKind; label: string; cadence: string; last: string | null; daysSince: number | null; dueOn: string; due: boolean };

export interface CadenceOverride {
  weightEveryDays?: number | null;
  circumferencesEveryDays?: number | null;
  tier?: string | null;
}

const days = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86_400_000);
const plus = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);

function cadenceLabel(everyDays: number, fallback: string): string {
  if (everyDays === 7) return "פעם בשבוע";
  if (everyDays === 14) return "פעם בשבועיים";
  if (everyDays === 30) return "פעם בחודש";
  if (everyDays > 0) return `כל ${everyDays} ימים`;
  return fallback;
}

export function resolveMeasurementCadence(override?: CadenceOverride) {
  const weightDays = override?.weightEveryDays && override.weightEveryDays > 0 ? override.weightEveryDays : MEASUREMENT_PLAN.weight.everyDays;
  const circDays = override?.circumferencesEveryDays && override.circumferencesEveryDays > 0 ? override.circumferencesEveryDays : MEASUREMENT_PLAN.circumferences.everyDays;
  return {
    weight: { everyDays: weightDays, label: MEASUREMENT_PLAN.weight.label, cadence: cadenceLabel(weightDays, MEASUREMENT_PLAN.weight.cadence) },
    circumferences: { everyDays: circDays, label: MEASUREMENT_PLAN.circumferences.label, cadence: cadenceLabel(circDays, MEASUREMENT_PLAN.circumferences.cadence) },
  };
}

export function measurementsDue(rows: MeasurementRow[], today: string, override?: CadenceOverride): MeasurementDue[] {
  const plan = resolveMeasurementCadence(override);
  const lastOf = (pick: (r: MeasurementRow) => boolean) => rows.filter(pick).map((r) => r.measured_on).sort().at(-1) ?? null;
  const last = {
    weight: lastOf((r) => r.weight_kg !== null && r.weight_kg !== undefined),
    circumferences: lastOf((r) => !!r.circumferences_cm && typeof r.circumferences_cm === "object" && Object.keys(r.circumferences_cm as object).length > 0),
  };
  return (Object.keys(plan) as MeasurementKind[]).map((kind) => {
    const p = plan[kind];
    const l = last[kind];
    const since = l ? days(l, today) : null;
    const dueOn = l ? plus(l, p.everyDays) : today;
    return { kind, label: p.label, cadence: p.cadence, last: l, daysSince: since, dueOn, due: since === null || since >= p.everyDays };
  });
}
