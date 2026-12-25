import { addDaysIso } from "./dates";

/** The periods of the business overview, and what each is compared with. */
export const PERIODS = [["month", "החודש"], ["last", "חודש שעבר"], ["quarter", "3 חודשים"], ["year", "השנה"], ["custom", "אחר"]] as const;
export type PeriodKey = typeof PERIODS[number][0];
export type Range = { from: string; to: string };
export type Period = Range & { key: PeriodKey; before: Range; error?: string };

const MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
const SHORT = ["ינו׳", "פבר׳", "מרץ", "אפר׳", "מאי", "יוני", "יולי", "אוג׳", "ספט׳", "אוק׳", "נוב׳", "דצמ׳"];
export const monthName = (ym: string, short = false) => (short ? SHORT : MONTHS)[Number(ym.slice(5, 7)) - 1];
export const addMonths = (ym: string, n: number) => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
export const monthEnd = (ym: string) => addDaysIso(addMonths(ym, 1) + "-01", -1);
/** The same day in another month, or its last day when it is shorter. */
const sameDay = (ym: string, day: string) => { const end = monthEnd(ym), d = `${ym}-${day}`; return d > end ? end : d; };
const isDay = (v?: string): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;

export function readPeriod(q: { period?: string; from?: string; to?: string }, today: string): Period {
  const month = today.slice(0, 7), day = today.slice(8);
  const known = PERIODS.some(([k]) => k === q.period) ? q.period as PeriodKey : q.from || q.to ? "custom" : "month";
  const base = { key: "month" as PeriodKey, from: month + "-01", to: today, before: { from: addMonths(month, -1) + "-01", to: sameDay(addMonths(month, -1), day) } };
  if (known === "last") { const a = addMonths(month, -1), b = addMonths(month, -2); return { key: known, from: a + "-01", to: monthEnd(a), before: { from: b + "-01", to: monthEnd(b) } }; }
  if (known === "quarter") return { key: known, from: addMonths(month, -2) + "-01", to: today, before: { from: addMonths(month, -5) + "-01", to: sameDay(addMonths(month, -3), day) } };
  if (known === "year") { const y = Number(today.slice(0, 4)) - 1; return { key: known, from: today.slice(0, 5) + "01-01", to: today, before: { from: `${y}-01-01`, to: sameDay(`${y}-${today.slice(5, 7)}`, day) } }; }
  if (known === "custom") {
    if (!q.from && !q.to) return { ...base, key: known };
    const from = q.from ?? base.from, to = q.to ?? today;
    if (!isDay(from) || !isDay(to) || to < from) return { ...base, key: known, error: "תאריך הסיום צריך להיות אחרי תאריך ההתחלה." };
    if (to > today) return { ...base, key: known, error: "אפשר לבחור תאריכים עד היום." };
    const length = Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
    if (length > 365) return { ...base, key: known, error: "אפשר לבחור עד שנה אחת." };
    return { key: known, from, to, before: { from: addDaysIso(from, -length - 1), to: addDaysIso(from, -1) } };
  }
  return base;
}

const day = (d: string, year: boolean) => `${Number(d.slice(8))} ב${monthName(d)}${year ? " " + d.slice(0, 4) : ""}`;
export function periodText({ from, to }: Range, year = true) {
  if (from === to) return day(from, year);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))} עד ${day(to, year)}`;
  return `${day(from, from.slice(0, 4) !== to.slice(0, 4))} עד ${day(to, year || from.slice(0, 4) !== to.slice(0, 4))}`;
}

/** The first month of the chart: the year, or at least six months, and a year at most. */
export function chartFrom(p: Period, today: string) {
  const month = today.slice(0, 7), farthest = addMonths(month, -11);
  let from = p.key === "year" ? today.slice(0, 5) + "01" : addMonths(month, -5);
  if (p.from.slice(0, 7) < from) from = p.from.slice(0, 7);
  if (from < farthest) from = farthest;
  return from;
}

/** Months before the first payment say nothing, but six always stay, so that a month is seen beside others. */
export const chartMonths = <T extends { month: string }>(months: T[], first: string | null) => months.filter((m, i) => i >= months.length - 6 || (first !== null && m.month >= first.slice(0, 7)));

/** Round steps for the axis, from zero, or from below zero when more went back than came in. */
export function axis(values: number[]) {
  const top = Math.max(0, ...values), low = Math.min(0, ...values), span = Math.max(top - low, 100);
  const unit = 10 ** Math.floor(Math.log10(span / 3)), step = [1, 2, 5, 10].map((n) => n * unit).find((s) => span / s <= 4)!;
  const min = Math.floor(low / step) * step, max = Math.max(step, Math.ceil(top / step) * step);
  return { min, max, ticks: Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step) };
}

export type Sums = Record<string, { net: number; back: number; count: number }>;
export type Overview = {
  today: string; income: Sums; income_before: Sums; first_payment: string | null; first_membership: string | null;
  months: { month: string; sum: Sums }[];
  debt: { sum: Record<string, number>; people: number; unknown: number };
  people: Record<"active" | "joined" | "left" | "ending", { count: number; names: string[] }>;
  active_before: number;
  workouts: { total: number; done: number }; workouts_before: { total: number; done: number };
  attendance: { relationship_id: string; name: string; total: number; done: number }[];
};
export type MoneyRow = { id: string; kind: "payment" | "refund"; on_date: string; relationship_id: string; name: string; plan: string | null; amount_minor: number; currency: string; method: string;
  reference: string | null; note: string | null; payment_id: string; refunded_minor: number; linked: boolean };
export type PersonRow = { relationship_id: string; name: string; plan: string | null; tier: string; starts_on: string; until: string; remaining_sessions: number | null };
export type DebtRow = { relationship_id: string; name: string; currency: string; owed_minor: number; since: string; charges: number };
export type AttendanceRow = { relationship_id: string; name: string; total: number; done: number; partial: number };

/** "אחד יותר", "3 פחות", "בלי שינוי", or why there is nothing to compare with. */
export function change(now: number, before: number, comparable: boolean, show: (n: number) => string = (n) => n === 1 ? "אחד" : String(n)) {
  if (!comparable) return "אין נתונים להשוואה";
  return now === before ? "בלי שינוי" : `${show(Math.abs(now - before))} ${now > before ? "יותר" : "פחות"}`;
}
