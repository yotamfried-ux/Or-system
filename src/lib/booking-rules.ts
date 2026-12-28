import { z } from "zod";
import { addDaysIso, formatDate, localDate } from "@/lib/dates";
import { lengthRange, usualLengths, type Hours } from "@/lib/calendar";

// The rules of moving and cancelling, in the words that the coach and the trainee both read. No database here.
export type Rules = { availability?: Hours; min_lead_minutes?: number; horizon_days?: number; min_interval_minutes?: number; reschedule_notice_minutes?: number; cancel_notice_minutes?: number };
export type Booking = { modes?: Record<string, Rules & { capacity?: number }>; exception_dates?: string[]; approval_required?: boolean; no_show?: { auto_restrict_after: number }; session_minutes?: number; session_lengths?: number[] };
export const dayNames = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
export const rulesOf = (b: Booking | null | undefined): Rules => b?.modes?.personal ?? {};

export const minutesText = (m: number) => m >= 4320 && m % 1440 === 0 ? `${m / 1440} ימים` : m === 60 ? "שעה" : m === 120 ? "שעתיים" : m % 60 === 0 ? `${m / 60} שעות` : `${m} דקות`;
export const daysText = (d: number) => ({ 1: "יום", 2: "יומיים", 7: "שבוע", 14: "שבועיים", 30: "חודש" } as Record<number, string>)[d] ?? `${d} ימים`;
const long = (day: string, opts: Intl.DateTimeFormatOptions) => formatDate(day + "T12:00:00Z", { day: "numeric", ...opts });
/** The year is written once, and only when it is not this one. A month that both ends share is written once too. */
export function rangeText(from: string, to: string): string {
  const year = to.slice(0, 4) !== localDate(new Date()).slice(0, 4) ? { year: "numeric" } as const : {};
  if (from === to) return long(from, { weekday: "long", month: "long", ...year });
  const first = from.slice(0, 7) === to.slice(0, 7) ? {} : from.slice(0, 4) === to.slice(0, 4) ? { month: "long" } as const : { month: "long", year: "numeric" } as const;
  return `${long(from, first)} עד ${long(to, { month: "long", ...year })}`;
}
const daysOf = (a: number, b: number) => a === b ? dayNames[a] : `${dayNames[a]}${b === a + 1 ? " ו" : " עד "}${dayNames[b]}`;
export const hasHours = (h?: Hours) => Object.values(h ?? {}).some((r) => r.length);

/** Neighbouring days with the same hours read as one: "ראשון עד חמישי, מ־07:00 עד 12:00". */
export function hoursLines(hours: Hours): string[] {
  const groups: { from: number; to: number; text: string }[] = [];
  for (let i = 0; i < 7; i++) {
    const text = (hours[i] ?? []).map(([a, b]) => `מ־${a} עד ${b}`).join(" ו") || "סגור", last = groups.at(-1);
    if (last?.text === text) last.to = i; else groups.push({ from: i, to: i, text });
  }
  return groups.map((g) => `${daysOf(g.from, g.to)}: ${g.text}`);
}
export function hoursShort(hours?: Hours): string {
  if (!hours) return "בלי הגבלת שעות";
  const open = dayNames.map((_, i) => i).filter((i) => hours[i]?.length);
  if (!open.length) return "כל הימים סגורים";
  const runs: [number, number][] = [];
  for (const i of open) { const last = runs.at(-1); if (last?.[1] === i - 1) last[1] = i; else runs.push([i, i]); }
  return (open.length === 1 ? "יום " : "ימים ") + runs.map(([a, b]) => daysOf(a, b)).join(", ");
}

/** What holds for a trainee who wants to move or cancel a workout with the coach. `signed`: her sessions are under the terms with the 48 hours. */
export function traineeLines(rules: Rules, { asks, signed, hours }: { asks: boolean; signed: boolean; hours: boolean }): string[] {
  const lines: string[] = [];
  if (asks) lines.push("כדי להזיז אימון פרונטלי כותבים לאור, והיא קובעת מועד חדש. לבטל אפשר לבד.");
  else {
    lines.push(`אפשר להזיז אימון פרונטלי${rules.horizon_days ? `, עד ${daysText(rules.horizon_days)} קדימה` : ""}. המועד החדש נשמר מיד ומחכה לאישור של אור.`);
    if (rules.min_lead_minutes) lines.push(`המועד החדש צריך להיות לפחות בעוד ${minutesText(rules.min_lead_minutes)}.`);
    if (rules.min_interval_minutes) lines.push(`בין שני אימונים פרונטליים צריכות לעבור לפחות ${minutesText(rules.min_interval_minutes)}.`);
    if (rules.reschedule_notice_minutes && !signed) lines.push(`אפשר להזיז עד ${minutesText(rules.reschedule_notice_minutes)} לפני האימון.`);
    if (hours && rules.availability) lines.push(`השעות של אור. ${hoursLines(rules.availability).join(". ")}.`);
  }
  if (rules.cancel_notice_minutes && !signed) lines.push(`אפשר לבטל עד ${minutesText(rules.cancel_notice_minutes)} לפני האימון.`);
  if (signed) lines.push("ב־48 השעות שלפני האימון, הזזה או ביטול נספרים כאימון. לפני האישור תופיע שאלה.");
  return lines;
}

/** Dates in a row become one line. */
export function runs(dates: string[]): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = [];
  for (const d of [...new Set(dates)].sort()) { const last = out.at(-1); if (last && addDaysIso(last.to, 1) === d) last.to = d; else out.push({ from: d, to: d }); }
  return out;
}

/** How many usual lengths fit in one glance. */
export const LENGTHS_MAX = 10;
const length = z.number().int().min(lengthRange.min).max(lengthRange.max);
const WEEK = ["0", "1", "2", "3", "4", "5", "6"] as const;
const time = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/), date = z.iso.date();
export const bookingChange = z.discriminatedUnion("type", [
  z.object({ type: z.literal("hours"), hours: z.partialRecord(z.enum(WEEK), z.array(z.tuple([time, time])).max(6)).nullable() }),
  z.object({ type: z.literal("length"), minutes: length }),
  z.object({ type: z.literal("lengths"), lengths: z.array(length).min(1).max(LENGTHS_MAX) }),
  z.object({ type: z.literal("mover"), asks: z.boolean() }),
  z.object({ type: z.literal("lead"), minutes: z.number().int().min(1).max(43200).nullable() }),
  z.object({ type: z.literal("far"), days: z.number().int().min(1).max(730).nullable() }),
  z.object({ type: z.literal("drop"), rule: z.enum(["min_interval_minutes", "reschedule_notice_minutes", "cancel_notice_minutes"]) }),
  z.object({ type: z.literal("close"), from: date, to: date }),
  z.object({ type: z.literal("open"), from: date, to: date }),
]);
export type BookingChange = z.infer<typeof bookingChange>;
export const CLOSED_MAX = 366;

/** One change on top of what holds now. Everything that is not on these screens stays as it is. A text means: refused, and why. */
export function applyBooking(now: Booking, change: BookingChange, today: string): Booking | string {
  const rule = (patch: Partial<Rules>): Booking => {
    const personal = Object.fromEntries(Object.entries({ ...rulesOf(now), ...patch }).filter(([, v]) => v !== undefined)) as Rules;
    return { ...now, modes: { ...now.modes, personal } };
  };
  switch (change.type) {
    case "hours": {
      if (!change.hours) return rule({ availability: undefined });
      const hours: Hours = {};
      for (const day of WEEK) {
        const sorted = [...(change.hours[day] ?? [])].sort((a, b) => a[0].localeCompare(b[0]));
        if (sorted.some(([a, b]) => a >= b)) return "שעת הסיום צריכה להיות אחרי שעת ההתחלה.";
        if (sorted.some(([a], i) => i > 0 && a < sorted[i - 1][1])) return "השעות האלה חופפות לשעות שכבר נקבעו באותו יום.";
        if (sorted.length) hours[day] = sorted;
      }
      return rule({ availability: hasHours(hours) ? hours : undefined });
    }
    case "length": return { ...now, session_minutes: change.minutes };
    case "lengths": {
      const { minutes } = usualLengths(now), next = [...new Set(change.lengths)].sort((a, b) => a - b);
      return next.includes(minutes) ? { ...now, session_lengths: next } : "האורך הרגיל נשאר ברשימה. קודם בוחרים אורך רגיל אחר.";
    }
    case "mover": return { ...now, approval_required: change.asks };
    case "lead": return rule({ min_lead_minutes: change.minutes ?? undefined });
    case "far": return rule({ horizon_days: change.days ?? undefined });
    case "drop": return rule(change.rule === "min_interval_minutes" ? { min_interval_minutes: undefined }
      : change.rule === "reschedule_notice_minutes" ? { reschedule_notice_minutes: undefined } : { cancel_notice_minutes: undefined });
    case "close": case "open": {
      if (change.to < change.from) return "התאריך האחרון צריך להיות אחרי הראשון.";
      if (change.type === "close" && change.from < today) return "אפשר לסגור ימים מהיום והלאה.";
      if (addDaysIso(change.from, CLOSED_MAX) <= change.to) return "אפשר לסגור עד שנה בבת אחת.";
      // Reports still read the last three months. Older closed days have nothing left to say.
      const kept = (now.exception_dates ?? []).filter((d) => d >= addDaysIso(today, -100) && (d < change.from || d > change.to));
      if (change.type === "close") for (let d = change.from; d <= change.to; d = addDaysIso(d, 1)) kept.push(d);
      if (kept.length > CLOSED_MAX) return "יש כבר יותר מדי ימים סגורים. אפשר לפתוח ימים שלא צריך ולנסות שוב.";
      return { ...now, exception_dates: kept.sort() };
    }
  }
}

/** The holidays of the next year on which work stops in Israel. Only offered: a day is closed when the coach closes it. */
export function holidays(today: string): { name: string; from: string; to: string }[] {
  const hebrew = new Intl.DateTimeFormat("en-u-ca-hebrew", { day: "numeric", month: "long", timeZone: "UTC" });
  const names: Record<string, [string, number]> = { "1 Tishri": ["ראש השנה", 2], "10 Tishri": ["יום כיפור", 1], "15 Tishri": ["סוכות", 1], "22 Tishri": ["שמחת תורה", 1],
    "15 Nisan": ["פסח", 1], "21 Nisan": ["שביעי של פסח", 1], "5 Iyar": ["יום העצמאות", 1], "6 Sivan": ["שבועות", 1] };
  const out: { name: string; from: string; to: string }[] = [];
  for (let i = 0; i < 365; i++) {
    const day = addDaysIso(today, i), at = new Date(day + "T12:00:00Z");
    const parts = Object.fromEntries(hebrew.formatToParts(at).map((p) => [p.type, p.value])), found = names[`${parts.day} ${parts.month}`];
    if (!found) continue;
    // Independence Day is moved away from the Sabbath, and from a Monday whose eve would follow it.
    const week = at.getUTCDay(), shift = found[0] !== "יום העצמאות" ? 0 : week === 5 ? -1 : week === 6 ? -2 : week === 1 ? 1 : 0;
    const from = addDaysIso(day, shift);
    if (from >= today) out.push({ name: found[0], from, to: addDaysIso(from, found[1] - 1) });
  }
  return out;
}
