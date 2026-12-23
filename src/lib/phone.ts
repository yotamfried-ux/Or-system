/** Digits for a wa.me link. A local Israeli number (050…) gets the country code; anything unclear gets no link. */
export function waNumber(phone: string): string | null {
  const text = phone.trim(), digits = text.replace(/\D/g, "");
  const full = text.startsWith("+") ? digits : digits.startsWith("00") ? digits.slice(2) : digits.startsWith("0") ? "972" + digits.slice(1) : digits.startsWith("972") ? digits : "";
  return /^[1-9]\d{8,14}$/.test(full) ? full : null;
}
