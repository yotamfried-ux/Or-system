/** Autofill and copied numbers bring invisible direction marks and typographic dashes, which the database refuses. */
export const cleanPhone = (text: string) => text.normalize("NFKC")
  .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "").replace(/[\u2010-\u2015\u2212\u05be]/g, "-").replace(/\s+/g, " ").trim();

/** Same rule as the phone columns in the database, plus enough digits to be a number someone can call. */
export const validPhone = (text: string) => /^[+0-9() .-]{5,35}$/.test(text) && text.replace(/\D/g, "").length >= 7;

/** A local number typed into a search (050…, 050-1…) also finds the same number saved with the country code. */
export const phoneQuery = (text: string) => /^0[\d() -]{2,}$/.test(text.trim()) ? text.trim().replace(/\D/g, "").slice(1) : text;

/** Digits for a wa.me link. A local Israeli number (050…) gets the country code; anything unclear gets no link. */
export function waNumber(phone: string): string | null {
  const text = phone.trim(), digits = text.replace(/\D/g, "");
  const full = text.startsWith("+") ? digits : digits.startsWith("00") ? digits.slice(2) : digits.startsWith("0") ? "972" + digits.slice(1) : digits.startsWith("972") ? digits : "";
  return /^[1-9]\d{8,14}$/.test(full) ? full : null;
}
