import { formatShortDate } from "./dates";
import { money, tierLabel } from "./price";

export type Charge = {
  charge_id: string; relationship_id: string; membership_id: string; name: string; title: string | null; tier: string; kind: "initial" | "renewal"; seq: number;
  period_from: string; period_to: string; due_on: string; amount_minor: number | null; covered_minor: number | null; remaining_minor: number | null;
  currency: string | null; unknown_reason: string | null; revision: number; method: string;
};
export type ChargesPage = { today: string; open: Charge[]; soon: Charge[]; unknown: Charge[]; credit: { relationship_id: string; membership_id: string; name: string; credit_minor: number; currency: string }[] };

/** The mark keeps a number after a Latin plan name in its place. "ליווי בסיס · 3.11.2026–2.12.2026" */
export const chargeFor = (c: Charge) => `${c.title ?? tierLabel[c.tier] ?? c.tier} · ${formatShortDate(c.period_from)}–${formatShortDate(c.period_to)}`.replace(/ · /g, " \u200f· ");
export const WHY_UNKNOWN: Record<string, string> = {
  renewal_price: "המסגרת חודשה בלי שנקבע מחיר לתקופה הזו", no_price: "המסגרת נפתחה בלי מחיר", changed: "המסלול הוחלף באמצע התקופה. צריך להחליט כמה לחייב עליה",
};
/** One line on when it falls due, and what already came in. */
export function chargeNote(c: Charge, today: string) {
  const n = Math.round((Date.parse(today) - Date.parse(c.due_on)) / 86400000);
  const when = n === 0 ? "לתשלום היום" : n > 0 ? `לתשלום מ־${formatShortDate(c.due_on)}` : `לתשלום ב־${formatShortDate(c.due_on)}`;
  return c.covered_minor ? `${when} · שולמו ${money(c.covered_minor, c.currency ?? "ILS")} מתוך ${money(c.amount_minor!, c.currency ?? "ILS")}` : when;
}
