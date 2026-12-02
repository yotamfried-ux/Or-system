// Asia/Jerusalem business calendar helpers (dates shown are local calendar dates).
export const TZ = "Asia/Jerusalem";

export function localDate(d: Date | string, tz = TZ): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(d));
  return p; // YYYY-MM-DD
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
export const formatShortDate = (d: Date | string) => new Intl.DateTimeFormat("he-IL", { timeZone: TZ, day: "numeric", month: "numeric", year: "numeric" }).format(new Date(d));

/** UTC instant bounds of a local date range (inclusive dates). */
export function localRangeToUtc(startDate: string, endDate: string) {
  // Israel is UTC+2/+3; widen by a day each side and filter by localDate afterwards for exactness.
  const from = new Date(startDate + "T00:00:00Z"); from.setUTCDate(from.getUTCDate() - 1);
  const to = new Date(endDate + "T23:59:59Z"); to.setUTCDate(to.getUTCDate() + 1);
  return { from: from.toISOString(), to: to.toISOString() };
}
