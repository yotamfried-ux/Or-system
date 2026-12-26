import { localDate } from "./dates";

// The coach's calendar in numbers: minutes from midnight, columns, and what may come next. No database and no browser here.
export type Kind = "coach" | "self";
/** Working hours by weekday, "0" for Sunday, as the booking settings store them. */
export type Hours = Record<string, [string, string][]>;

export const STEP = 15;
/** The lengths of a workout that the coach uses, until she makes her own list, and what she may enter for a single one. */
export const lengths = [30, 45, 60, 75, 90, 120];
export const lengthRange = { min: 15, max: 240 };
export const validLength = (m: unknown): m is number => Number.isInteger(m) && (m as number) >= lengthRange.min && (m as number) <= lengthRange.max;
/** Her list, shortest first, always with the usual one in it. */
export function usualLengths(settings?: { session_minutes?: number; session_lengths?: number[] } | null) {
  const minutes = settings?.session_minutes ?? 60;
  return { minutes, lengths: [...new Set([...(settings?.session_lengths ?? lengths), minutes])].sort((a, b) => a - b) };
}
export const minuteOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
export const clock = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
export const span = (minute: number, minutes: number) => `${clock(minute)}–${clock(Math.min(minute + minutes, 1440) % 1440)}`;
export const lengthText = (minutes: number) => minutes === 60 ? "שעה" : minutes === 90 ? "שעה וחצי" : minutes === 120 ? "שעתיים" : `${minutes} דקות`;
export const weekday = (day: string) => new Date(day + "T00:00:00Z").getUTCDay();

/** Where a dragged item lands: a quarter of an hour, inside the hours on screen. */
export const snap = (minute: number, from: number, to: number) => Math.max(from, Math.min(Math.round(minute / STEP) * STEP, to - STEP));

/** Items that overlap stand side by side: which lane each one gets, and out of how many. */
export function lanes<T extends { id: string; start: number; minutes: number }>(items: T[]): Map<string, { lane: number; of: number }> {
  const placed = new Map<string, { lane: number; of: number }>();
  let cluster: { item: T; lane: number }[] = [], end = -1;
  const close = () => {
    const of = Math.max(0, ...cluster.map((x) => x.lane + 1));
    for (const x of cluster) placed.set(x.item.id, { lane: x.lane, of });
    cluster = [];
  };
  for (const item of [...items].sort((a, b) => a.start - b.start || b.minutes - a.minutes || a.id.localeCompare(b.id))) {
    if (item.start >= end) close();
    const taken = new Set(cluster.filter((x) => x.item.start + x.item.minutes > item.start).map((x) => x.lane));
    let lane = 0; while (taken.has(lane)) lane++;
    cluster.push({ item, lane });
    end = Math.max(cluster.length > 1 ? end : -1, item.start + item.minutes);
  }
  close();
  return placed;
}

/** The hours the grid shows: the working hours, or 06:00 to 22:00 without them, and more when something stands outside. */
export function shownHours(items: { start: number; minutes: number }[], hours?: Hours) {
  const work = Object.values(hours ?? {}).flat();
  const starts = [...items.map((x) => x.start), ...(work.length ? work.map(([a]) => minuteOf(a)) : [360])];
  const ends = [...items.map((x) => x.start + x.minutes), ...(work.length ? work.map(([, b]) => minuteOf(b)) : [1320])];
  return { from: Math.floor(Math.min(...starts) / 60) * 60, to: Math.min(1440, Math.ceil(Math.max(...ends) / 60) * 60) };
}

/** The parts of a day outside the working hours. Without working hours there are none. */
export function closedParts(day: string, from: number, to: number, hours: Hours | undefined, closed: boolean): [number, number][] {
  if (closed) return [[from, to]];
  if (!hours) return [];
  const parts: [number, number][] = [];
  let at = from;
  for (const [a, b] of [...(hours[weekday(day)] ?? [])].sort((x, y) => minuteOf(x[0]) - minuteOf(y[0]))) {
    if (minuteOf(a) > at) parts.push([at, Math.min(minuteOf(a), to)]);
    at = Math.max(at, minuteOf(b));
  }
  if (at < to) parts.push([at, to]);
  return parts;
}

/** The workout after the one planned last. After the end it starts again. */
export const following = (workouts: { key: string }[], last?: string | null) =>
  workouts.length ? workouts[(workouts.findIndex((w) => w.key === last) + 1) % workouts.length].key : "";

/** The six weeks a month stands in, Sunday first. */
export function monthDays(day: string): string[] {
  const first = new Date(day.slice(0, 7) + "-01T00:00:00Z");
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
  first.setUTCDate(1 - first.getUTCDay());
  const count = Math.ceil(((+last - +first) / 86400000 + 1) / 7) * 7;
  return Array.from({ length: count }, (_, i) => new Date(+first + i * 86400000).toISOString().slice(0, 10));
}

/** Asks a calendar that is already on the screen to open the panel of a workout. */
export const SHOW_ITEM = "calendar:item";
/** One workout in the calendar, with its panel open. */
export const itemHref = (id: string, at: Date | string) => `/coach/calendar?w=${localDate(at)}&item=${id}`;
