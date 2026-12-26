/** When a reminder comes before a workout, as an ISO 8601 duration: "P1D" is the morning of the day before, "PT2H" two hours before. */
export const maxLeads = 5;
export const commonLeads = ["P1D", "PT3H", "PT2H", "PT1H", "PT30M"];
export type LeadUnit = "minute" | "hour" | "day";
export const leadLimit: Record<LeadUnit, readonly [number, number]> = { minute: [15, 180], hour: [1, 48], day: [1, 14] };

/** Null when it is out of range. Whole hours are written as hours, so that one time has one name. */
export function leadOf(n: number, unit: LeadUnit): string | null {
  const [least, most] = leadLimit[unit];
  if (!Number.isInteger(n) || n < least || n > most) return null;
  return unit === "day" ? `P${n}D` : unit === "hour" ? `PT${n}H` : n % 60 ? `PT${n}M` : `PT${n / 60}H`;
}

function parts(lead: string): { n: number; unit: LeadUnit } | null {
  const m = /^P(?:(\d+)D|T(\d+)H|T(\d+)M)$/.exec(lead);
  return m && { n: Number(m[1] ?? m[2] ?? m[3]), unit: m[1] ? "day" : m[2] ? "hour" : "minute" };
}
const minutes = (lead: string) => { const p = parts(lead); return p ? p.n * { day: 1440, hour: 60, minute: 1 }[p.unit] : 0; };

/** The furthest first, as the database keeps them. */
export const ordered = (leads: string[]) => [...leads].sort((a, b) => minutes(b) - minutes(a) || (a < b ? -1 : 1));
export const sameLeads = (a: string[] | null, b: string[] | null) => (a && ordered(a).join()) === (b && ordered(b).join());

/** Only what the database accepts, or null. */
export function leadsFrom(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > maxLeads || new Set(value).size !== value.length) return null;
  return value.every((x) => { const p = typeof x === "string" ? parts(x) : null; return p && leadOf(p.n, p.unit) === x; }) ? ordered(value) : null;
}

export function leadText(lead: string): string {
  const p = parts(lead);
  if (!p) return "";
  const { n, unit } = p;
  const words = { P1D: "יום", P2D: "יומיים", P7D: "שבוע", P14D: "שבועיים", PT1H: "שעה", PT2H: "שעתיים", PT30M: "חצי שעה", PT90M: "שעה וחצי" } as Record<string, string>;
  return `${words[lead] ?? (unit === "day" ? `${n} ${n > 10 ? "יום" : "ימים"}` : unit === "hour" ? `${n} שעות` : `${n} דקות`)} לפני`;
}
export const leadsText = (leads: string[]) => leads.length ? ordered(leads).map(leadText).join(", ") : "בלי תזכורת";

/** When the reminder of a workout at 18:00 arrives, and what it says of the day. Nights are as in the usual quiet hours. */
export function leadSample(lead: string): { at: string; day: "היום" | "מחר" | null } {
  const p = parts(lead)!, of = (days: number) => days === 0 ? "היום" : days === 1 ? "מחר" : null;
  if (p.unit === "day") return { at: "09:00", day: of(p.n) };
  const left = 18 * 60 - minutes(lead), inDay = ((left % 1440) + 1440) % 1440, days = -Math.floor(left / 1440);
  if (inDay < 480 || inDay >= 1320) return { at: "20:00", day: of(inDay < 480 ? days + 1 : days) };
  return { at: `${String(Math.floor(inDay / 60)).padStart(2, "0")}:${String(inDay % 60).padStart(2, "0")}`, day: of(days) };
}
