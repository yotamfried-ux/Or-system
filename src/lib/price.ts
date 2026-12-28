import { formatShortDate } from "./dates";

/** An amount as people write it: whole shekels without zeros, agorot only when there are any. */
export function money(minor: number, currency = "ILS") {
  return new Intl.NumberFormat("he-IL", { style: "currency", currency, minimumFractionDigits: minor % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(minor / 100);
}
export const tierLabel: Record<string, string> = { basic: "ליווי Basic", premium: "ליווי Premium", personal: "אימונים אישיים", group: "קבוצתי" };
/** One pair of words for the two ways of training, everywhere: face to face with Or, or alone by the program. */
export type Way = "frontal" | "online";
export const WAY: Record<Way, string> = { frontal: "פרונטלי", online: "אונליין" };
export const wayOf = (tier: string | null | undefined): Way | null => tier === "personal" || tier === "group" ? "frontal" : tier === "basic" || tier === "premium" ? "online" : null;
export const BASIS: Record<string, string> = { month: "לחודש", term: "לכל התקופה" };
/** Zero that was never saved in the price list form is a price nobody set, not a free package. */
export const priceSet = (v: { price_minor: number | null; price_basis: PriceBasis }) => v.price_minor !== null && (v.price_minor > 0 || v.price_basis !== null);
export type PriceBasis = "month" | "term" | null;

export type PriceVersion = {
  id: string; plan_id: string; version: number; state: string; title: string; tier: string; price_minor: number; price_basis: PriceBasis; currency: string;
  contract_months: number; session_count: number | null; available: boolean; effective_from: string; entitlements: { included?: string[] };
};
export type PriceRow = { plan_id: string; code: string; tier: string; now: PriceVersion | null; next: PriceVersion | null; last: PriceVersion | null; seen: number | null; members: number };

export type PriceEntry = {
  title: string; price_minor: number; price_basis: "month" | "term"; contract_months: number; session_count: number | null;
  included: string[]; available: boolean; effective_from: string; tier?: string;
};

/** Reads the price form. The first wrong field is named, so that the form can lead to it. */
export function priceEntry(form: FormData, today: string): PriceEntry | { ok: false; field: string; text: string } {
  const field = (name: string) => String(form.get(name) ?? "").trim();
  const wrong = (name: string, text: string) => ({ ok: false as const, field: name, text });
  const title = field("title"), price = field("price"), sessions = field("sessions"), from = field("from"), tier = field("tier");
  if (!title || title.length > 120) return wrong("title", "שם קצר, עד 120 תווים");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(price)) return wrong("price", "סכום בשקלים, בלי פסיקים, עד שתי ספרות אחרי הנקודה");
  const basis = field("basis");
  if (basis !== "month" && basis !== "term") return wrong("basis", "לבחור אם המחיר לחודש או לכל התקופה");
  const months = Number(field("months"));
  if (months !== 3 && months !== 6) return wrong("months", "3 או 6 חודשים");
  const packaged = tier === "personal" || tier === "group";
  if (packaged && sessions && !(/^\d{1,4}$/.test(sessions) && Number(sessions) >= 1 && Number(sessions) <= 1000)) return wrong("sessions", "מספר שלם בין 1 ל־1000");
  const included = field("included").split(/\r?\n/).map((x) => x.replace(/^[-•*]\s*/, "").trim()).filter(Boolean);
  if (included.length > 20) return wrong("included", "עד 20 שורות");
  if (included.some((x) => x.length > 200)) return wrong("included", "עד 200 תווים בשורה");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return wrong("from", "לבחור תאריך");
  if (from < today) return wrong("from", "מהיום והלאה");
  return {
    title, price_minor: Math.round(Number(price) * 100), price_basis: basis, contract_months: months,
    session_count: packaged && sessions ? Number(sessions) : null, included, available: form.get("offered") !== null, effective_from: from,
    ...(field("new") ? { tier } : {}),
  };
}

export function priceLine(v: PriceVersion) {
  return [priceSet(v) ? money(v.price_minor, v.currency) + (v.price_basis ? ` ${BASIS[v.price_basis]}` : "") : "עוד לא נקבע מחיר", `${v.contract_months} חודשים`,
    ...(v.session_count ? [`${v.session_count} מפגשים`] : [])].join(" · ");
}

/** Whom a change reaches, in one sentence. */
export function reach(members: number, from: string, today: string) {
  const when = from <= today ? "מהיום" : `מ־${formatShortDate(from + "T12:00:00Z")}`;
  const others = members === 0 ? "מסגרות שכבר נפתחו לא משתנות" : members === 1 ? "למתאמנת אחת כבר יש מסגרת במסלול הזה, והמחיר שסוכם איתה נשאר גם בחידוש"
    : `ל־${members} מתאמנים כבר יש מסגרת במסלול הזה, והמחיר שסוכם איתם נשאר גם בחידוש`;
  return `${when} המחיר חל על מסגרות חדשות ומופיע באתר, אם המסלול מוצג שם. ${others}.`;
}

/** One entry for every date on which a package's price or offer changes. `offer` is null while it is not offered. */
export type Offer = { plan_id: string; from: string; offer: PriceVersion | null };
export function offered(offers: Offer[], on: string): PriceVersion[] {
  const last = new Map<string, Offer>();
  for (const x of offers) if (x.from <= on && (last.get(x.plan_id)?.from ?? "") <= x.from) last.set(x.plan_id, x);
  return [...last.values()].flatMap((x) => (x.offer ? [x.offer] : []));
}
