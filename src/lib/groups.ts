import { formatDate, formatTime, localDate } from "./dates";

/** A group workout as one trainee sees it. Places are numbers: nothing here says who took them. */
export type GroupItem = {
  id: string; label: string; at: string; minutes: number;
  /** How many places there are, and how many cannot be had. No number: the coach did not set one. */
  places: number | null; taken: number;
  signUp: "open" | "approval" | null;
  mine: "in" | "asked" | "waiting" | "offered" | null;
  /** Until when an offered place is held. */
  until: string | null;
  /** Leaving now uses a session. */
  costs: boolean;
  /** How many are before me in the line. */
  ahead: number | null;
  /** How my last request ended. */
  before: string | null;
};
export const groupsHref = "/app/groups";
export const dayOf = (at: string | Date) => formatDate(at, { weekday: "long", day: "numeric", month: "numeric" });

export function untilText(until: string, now = new Date()) {
  return `${localDate(until) === localDate(now) ? "היום" : dayOf(until)} בשעה ${formatTime(until)}`;
}
export function placesText({ places, taken }: Pick<GroupItem, "places" | "taken">) {
  if (places === null) return "";
  const free = places - taken;
  return free <= 0 ? "אין מקום פנוי" : free === 1 ? "נשאר מקום אחד" : `נשארו ${free} מקומות`;
}

