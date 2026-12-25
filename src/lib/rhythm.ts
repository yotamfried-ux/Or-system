/** How often something is measured: every N days, weeks or months, or not at all. */
export const measureKinds = ["weight", "circumferences", "photos"] as const;
export type MeasureKind = (typeof measureKinds)[number];
export type Rhythm = { every?: number; unit: "day" | "week" | "month" | "off" };
export type Rhythms = Partial<Record<MeasureKind, Rhythm>>;
/** What or_private.rhythm_version answers. `saved` is written at this level, `own` holds here, `general` is what holds without it. */
export type RhythmVersion = { revision: number; saved: Rhythms; own: Rhythms; general: Rhythms; plans: MeasureKind[] };

export const measureLabel: Record<MeasureKind, string> = { weight: "משקל", circumferences: "היקפים", photos: "תמונות" };
export const unitLimit = { day: 365, week: 52, month: 12 } as const;
export const presets = { week: { every: 1, unit: "week" }, fortnight: { every: 2, unit: "week" }, month: { every: 1, unit: "month" } } as const satisfies Record<string, Rhythm>;

/** The ready-made choice that a rhythm equals. Older values were kept in days, where 30 days stood for a month. */
export function presetOf(r: Rhythm): keyof typeof presets | "off" | "other" {
  const of = `${r.every}${r.unit}`;
  return r.unit === "off" ? "off" : of === "7day" || of === "1week" ? "week" : of === "14day" || of === "2week" ? "fortnight" : of === "30day" || of === "1month" ? "month" : "other";
}

export function rhythmText(r: Rhythm): string {
  const known = { week: "פעם בשבוע", fortnight: "פעם בשבועיים", month: "פעם בחודש", off: "בלי תזכורת", other: "" }[presetOf(r)];
  if (known) return known;
  const n = r.every ?? 1;
  if (r.unit === "day") return n === 1 ? "כל יום" : n === 2 ? "כל יומיים" : n > 10 ? `כל ${n} יום` : `כל ${n} ימים`;
  if (r.unit === "month") return n === 2 ? "פעם בחודשיים" : `כל ${n} חודשים`;
  return `כל ${n} שבועות`;
}

/** Only what the database accepts, or null. */
export function rhythmsFrom(value: unknown): Rhythms | null {
  if (!value || typeof value !== "object") return null;
  const given = value as Partial<Record<string, Rhythm | null>>;
  if (Object.keys(given).some((k) => !measureKinds.some((kind) => kind === k))) return null;
  const out: Rhythms = {};
  for (const kind of measureKinds) {
    if (!Object.hasOwn(given, kind)) continue;
    const r = given[kind];
    if (!r) return null;
    if (r.unit === "off") { out[kind] = { unit: "off" }; continue; }
    const most = Object.hasOwn(unitLimit, r.unit) ? unitLimit[r.unit] : 0;
    if (!Number.isInteger(r.every) || r.every! < 1 || r.every! > most) return null;
    out[kind] = { every: r.every, unit: r.unit };
  }
  return out;
}

/** "הגיע הזמן למדוד משקל והיקפים ולהוסיף תמונות". */
export function measureNow(kinds: MeasureKind[]): string {
  const measured = kinds.filter((k) => k !== "photos").map((k) => measureLabel[k]);
  const all = [measured.length ? `למדוד ${measured.join(" ו")}` : "", kinds.includes("photos") ? "להוסיף תמונות" : ""].filter(Boolean);
  return `הגיע הזמן ${all.join(" ו")}`;
}
