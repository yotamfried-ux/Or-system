import { formatShortDate } from "./dates";
import { money, tierLabel } from "./price";

export type Charge = {
  charge_id: string; relationship_id: string; membership_id: string; name: string; title: string | null; tier: string; kind: "initial" | "renewal"; seq: number;
  period_from: string; period_to: string; due_on: string; amount_minor: number | null; covered_minor: number | null; remaining_minor: number | null;
  currency: string | null; unknown_reason: string | null; revision: number; method: string;
  /** Worked out from the price and the dates, and the coach did not say yet whether it was paid. A coming period is one too. */
  asked: boolean; price_basis?: "month" | "term" | null;
};
export type ChargesPage = { today: string; open: Charge[]; soon: Charge[]; unknown: Charge[]; asked: Charge[]; credit: { relationship_id: string; membership_id: string; name: string; credit_minor: number; currency: string }[] };

/** The mark keeps a number after a Latin plan name in its place. "ליווי בסיס · 3 חודשים" */
export const chargeFor = (c: Charge) => (c.title ?? tierLabel[c.tier] ?? c.tier).replace(/ · /g, " \u200f· ");
export const chargePeriod = (c: Charge) => `${formatShortDate(c.period_from)}–${formatShortDate(c.period_to)}`;
export const WHY_UNKNOWN: Record<string, string> = {
  renewal_price: "המסגרת חודשה בלי שנקבע מחיר לתקופה הזו", no_price: "המסגרת נפתחה בלי מחיר", changed: "המסלול הוחלף באמצע התקופה. צריך להחליט כמה לחייב עליה",
};
/** Its day has come, and it waits for the coach's answer. Until then it is no debt. */
export const toConfirm = (c: Charge, today: string) => c.asked && c.due_on <= today;
/** What the sum was worked out from. */
const BASIS = { month: "לפי מחיר חודשי", term: "לפי מחיר לכל התקופה" };
/** One line on when it falls due, and what already came in. */
export function chargeNote(c: Charge, today: string) {
  if (toConfirm(c, today)) return c.covered_minor ? `נרשמו ${money(c.covered_minor, c.currency ?? "ILS")} מתוך ${money(c.amount_minor!, c.currency ?? "ILS")}` : c.price_basis ? BASIS[c.price_basis] : "לפי המחיר שסוכם למסגרת";
  const n = Math.round((Date.parse(today) - Date.parse(c.due_on)) / 86400000);
  const when = n === 0 ? "לתשלום היום" : n > 0 ? `לתשלום מ־${formatShortDate(c.due_on)}` : `לתשלום ב־${formatShortDate(c.due_on)}`;
  return c.covered_minor ? `${when} · שולמו ${money(c.covered_minor, c.currency ?? "ILS")} מתוך ${money(c.amount_minor!, c.currency ?? "ILS")}` : when;
}
