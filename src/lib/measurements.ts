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

/** Every number a measurement can hold. `low` to `high` and `jump` (part of the previous value) only decide when to ask
 *  whether a number was typed as intended, such as 635 for 63.5. They are not a statement about health, and nothing is blocked. */
export const METRICS = [
  { key: "weight", label: "משקל", unit: "ק״ג", low: 30, high: 250, jump: 0.1 },
  { key: "chest", label: "חזה", unit: "ס״מ", low: 50, high: 200, jump: 0.15 },
  { key: "waist", label: "מותן", unit: "ס״מ", low: 40, high: 200, jump: 0.15 },
  { key: "abdomen", label: "בטן", unit: "ס״מ", low: 40, high: 200, jump: 0.15 },
  { key: "hips", label: "אגן", unit: "ס״מ", low: 50, high: 220, jump: 0.15 },
  { key: "thigh", label: "ירך", unit: "ס״מ", low: 25, high: 120, jump: 0.15 },
  { key: "arm", label: "זרוע", unit: "ס״מ", low: 12, high: 80, jump: 0.15 },
  { key: "bodyFat", label: "אחוז שומן", unit: "%", low: 4, high: 60, jump: 0.3 },
  { key: "steps", label: "צעדים", unit: "", low: 0, high: 60_000, jump: Infinity },
] as const;
export type MetricKey = (typeof METRICS)[number]["key"];
export const TAPE = METRICS.filter((m) => m.unit === "ס״מ");
export type Known = { value: number; date: string };
export type MetricRow = { measured_on: string; weight_kg: number | string | null; steps: number | null; body_fat_percent: number | string | null; circumferences_cm: unknown };

export function valueOf(row: MetricRow, key: MetricKey): number | null {
  const v = key === "weight" ? row.weight_kg : key === "steps" ? row.steps : key === "bodyFat" ? row.body_fat_percent
    : (row.circumferences_cm as Record<string, number> | null)?.[key];
  return v === null || v === undefined ? null : Number(v);
}

/** One metric over time, oldest first. */
export const seriesOf = (rows: MetricRow[], key: MetricKey): Known[] => rows
  .flatMap((r) => { const value = valueOf(r, key); return value === null ? [] : [{ value, date: r.measured_on }]; })
  .sort((a, b) => a.date.localeCompare(b.date));

/** For each metric, the measurement a new value on `date` is compared with: the last one before it, or the first after it. */
export function neighbours(rows: MetricRow[], date: string): Partial<Record<MetricKey, Known>> {
  return Object.fromEntries(METRICS.flatMap(({ key }) => {
    const all = seriesOf(rows, key).filter((p) => p.date !== date);
    const near = all.findLast((p) => p.date < date) ?? all[0];
    return near ? [[key, near]] : [];
  }));
}

/** 24.12.2026 for 2026-12-24. */
export const dateText = (iso: string) => iso.split("-").map(Number).reverse().join(".");
export const numberText = (v: number) => (Math.round(v * 100) / 100).toLocaleString("en-US");
export const withUnit = (key: MetricKey, v: number) => { const { unit } = METRICS.find((m) => m.key === key)!; return numberText(v) + (unit === "%" ? "%" : unit ? ` ${unit}` : ""); };

/** null for an empty field, NaN for something that is not a number. A comma is a decimal point, and in steps it is 8,123. */
export const parsed = (text: string | undefined, key?: MetricKey) => {
  const t = (text ?? "").trim();
  return t === "" ? null : Number(key === "steps" ? t.replace(/(\d),(?=\d{3}$)/, "$1") : t.replace(",", "."));
};

/** What is wrong with a value that cannot be saved at all, or null. */
export function refused(key: MetricKey, v: number | null): string | null {
  if (v === null) return null;
  if (key === "steps") return Number.isInteger(v) && v >= 0 && v <= 1_000_000 ? null : "מספר שלם של צעדים";
  if (key === "bodyFat") return v >= 0 && v <= 100 ? null : "אחוז בין 0 ל-100";
  return v >= 0.1 && v <= 9999 ? null : key === "weight" ? "משקל בק״ג, למשל 62.5" : "מידה בס״מ, למשל 71.5";
}

/** The question to ask before saving a value that looks like a slip, or null. */
export function doubt(key: MetricKey, v: number, near?: Known): string | null {
  const m = METRICS.find((x) => x.key === key)!;
  const far = near && Math.abs(v - near.value) > near.value * m.jump;
  if (!far && v >= m.low && v <= m.high) return null;
  return `${m.label} ${withUnit(key, v)}?` + (near ? ` במדידה ב־${dateText(near.date)} נרשם ${withUnit(key, near.value)}.` : " זה מספר חריג.");
}

/** "1.5 ק״ג פחות", "2 ס״מ יותר" or "בלי שינוי". */
export function changeText(key: MetricKey, now: number, then: number): string {
  const d = Math.round((now - then) * 100) / 100;
  return d === 0 ? "בלי שינוי" : `${withUnit(key, Math.abs(d))} ${d < 0 ? "פחות" : "יותר"}`;
}
