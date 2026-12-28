// Asia/Jerusalem business calendar helpers (dates shown are local calendar dates).
export const TZ = "Asia/Jerusalem";

const dateFormatters = new Map<string, Intl.DateTimeFormat>();

export function localDate(d: Date | string, tz = TZ): string {
  let fmt = dateFormatters.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
    dateFormatters.set(tz, fmt);
  }
  return fmt.format(new Date(d)); // YYYY-MM-DD
}

export function weekRange(today = new Date(), tz = TZ) {
  // Israeli week: Sunday → Saturday
  const local = new Date(localDate(today, tz) + "T00:00:00Z");
  const dow = local.getUTCDay();
  const start = new Date(local); start.setUTCDate(local.getUTCDate() - dow);
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setUTCDate(start.getUTCDate() + i); return d.toISOString().slice(0, 10); });
  return { start: days[0], end: days[6], days, today: local.toISOString().slice(0, 10) };
}

const dayNames = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];
export const dayShort = (isoDate: string) => dayNames[new Date(isoDate + "T00:00:00Z").getUTCDay()];

export function formatDate(d: Date | string, opts: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" }) {
  return new Intl.DateTimeFormat("he-IL", { timeZone: TZ, ...opts }).format(new Date(d));
}
export const formatTime = (d: Date | string) => new Intl.DateTimeFormat("he-IL", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(d));
/** The hour of a workout. One without an hour stands at the last minute of its day (the database holds it to that). */
export const workoutTime = (at: Date | string) => { const time = formatTime(at); return time === "23:59" ? "בלי שעה" : time; };
export const formatShortDate = (d: Date | string) => new Intl.DateTimeFormat("he-IL", { timeZone: TZ, day: "numeric", month: "numeric", year: "numeric" }).format(new Date(d));

/** Greeting that follows the hour in Israel, not the server's clock. */
export function greeting(now: Date = new Date()): string {
  const hour = Number(formatTime(now).slice(0, 2));
  if (hour < 5) return "לילה טוב";
  if (hour < 12) return "בוקר טוב";
  if (hour < 17) return "צהריים טובים";
  if (hour < 22) return "ערב טוב";
  return "לילה טוב";
}

/** Offset (minutes east of UTC) of `tz` at the given instant, from Intl (DST-correct). */
export function tzOffsetMinutes(instant: Date, tz = TZ): number {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(instant).filter((p) => p.type !== "literal").map((p) => [p.type, Number(p.value)]));
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return Math.round((asUtc - instant.getTime()) / 60000);
}

/** The UTC instant of local midnight at the start of `isoDate` in `tz` (handles DST days). */
export function localMidnightUtc(isoDate: string, tz = TZ): Date {
  const guess = new Date(isoDate + "T00:00:00Z");
  let t = guess.getTime() - tzOffsetMinutes(guess, tz) * 60000;
  t = guess.getTime() - tzOffsetMinutes(new Date(t), tz) * 60000; // re-evaluate at the candidate instant
  return new Date(t);
}

/** Exact UTC bounds [from, to) of an inclusive local date range. */
export function localRangeToUtc(startDate: string, endDate: string, tz = TZ) {
  const end = new Date(endDate + "T00:00:00Z"); end.setUTCDate(end.getUTCDate() + 1);
  return { from: localMidnightUtc(startDate, tz).toISOString(), to: localMidnightUtc(end.toISOString().slice(0, 10), tz).toISOString() };
}

/** UTC instant of a local wall-clock time ("HH:MM") on `isoDate` in `tz` (DST-correct, same method as localMidnightUtc). */
export function localDateTimeUtc(isoDate: string, hhmm: string, tz = TZ): Date {
  const [h, m] = hhmm.split(":").map(Number);
  const guess = new Date(`${isoDate}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00Z`);
  let t = guess.getTime() - tzOffsetMinutes(guess, tz) * 60000;
  t = guess.getTime() - tzOffsetMinutes(new Date(t), tz) * 60000;
  return new Date(t);
}

/** Adds whole days to an ISO date string. */
export function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(isoDate + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10);
}

/** Adds whole months to an ISO date, ending on the last day of a shorter month like the database does. */
export function addMonthsIso(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

/** Full years on the given local date. Born on 29 February: a year older on 1 March in other years. */
export function ageOn(birthDate: string, today = localDate(new Date())): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || birthDate > today) return null;
  return Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4)) - (today.slice(5) < birthDate.slice(5) ? 1 : 0);
}

/** The month a progress photo may belong to: "YYYY-MM", from 2020 to this month. null for anything else. */
export function photoMonth(value: unknown, today = localDate(new Date())): string | null {
  return typeof value === "string" && /^20[2-9]\d-(0[1-9]|1[0-2])$/.test(value) && value <= today.slice(0, 7) ? value : null;
}

/** The instant a coach means by a date and an hour in Israel, or what is wrong with them. */
export function localInstant(isoDate: string, hhmm: string): { at: string } | { problem: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate) || !Number.isFinite(Date.parse(isoDate + "T00:00:00Z")) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm)) return { problem: "התאריך או השעה לא תקינים." };
  const at = localDateTimeUtc(isoDate, hhmm);
  if (localDate(at) === isoDate && formatTime(at) === hhmm) return { at: at.toISOString() };
  if (addDaysIso(isoDate, 0) !== isoDate) return { problem: "התאריך לא קיים." };
  // The hour the clocks skip in spring must not silently become another one.
  return { problem: `ב-${formatShortDate(isoDate + "T12:00:00Z")} השעה ${hhmm} לא קיימת, כי השעון עובר לשעון קיץ. בחרי שעה אחרת.` };
}

/** The day a membership really ended: its own last date, or the day the coaching was closed when that came first. */
export function periodEnd(endsOn: string | null, closedAt: string | null): string | null {
  const closed = closedAt ? localDate(closedAt) : null;
  return endsOn && closed && closed < endsOn ? closed : endsOn;
}

/** "לפני 5 דק׳", for something that just happened. */
export const timeAgo = (iso?: string) => {
  if (!iso) return "";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 60) return `לפני ${Math.max(1, m)} דק׳`;
  const h = Math.round(m / 60); if (h < 24) return `לפני ${h} שע׳`;
  return formatDate(iso, { day: "numeric", month: "numeric" });
};
