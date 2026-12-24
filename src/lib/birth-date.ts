// Typing rules of the birth-date field. The field shows day/month/year; the form keeps an ISO date.

const ISO = /^\s*(\d{4})-(\d{2})-(\d{2})\s*$/;
const two = (n: number | string) => String(n).padStart(2, "0");

/** 1995-06-15 → 15/06/1995; anything else is returned as it is (a draft that was never finished). */
export const shown = (value: string) => value.replace(ISO, (_, y, m, d) => `${d}/${m}/${y}`);

/** Puts the slashes in while typing. "3/6" and "36" both become 03/06, because no day starts with 3 followed by 6. */
export function typed(raw: string, deleting = false): string {
  if (ISO.test(raw)) return shown(raw.trim());
  const parts = ["", "", ""], size = [2, 2, 4], high = [3, 1];
  let at = 0;
  for (const c of raw) {
    if (/\d/.test(c)) {
      if (at < 2 && parts[at].length === size[at]) at++;
      if (parts[at].length < size[at]) parts[at] += c;
      if (at < 2 && !deleting && parts[at].length === 1 && Number(c) > high[at]) parts[at] = "0" + c;
    } else if (at < 2 && parts[at]) {
      parts[at] = two(parts[at]);
      at++;
    }
  }
  const last = parts[2] ? 2 : parts[1] ? 1 : 0;
  const text = parts.slice(0, last + 1).join("/");
  return last < 2 && parts[last].length === 2 && !deleting ? text + "/" : text;
}

/** On leaving the field: 5/6/95 becomes 05/06/1995. */
export function finished(text: string, thisYear: number): string {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(text);
  if (!m) return text;
  const year = m[3].length === 4 ? m[3] : String(2000 + Number(m[3]) <= thisYear ? 2000 + Number(m[3]) : 1900 + Number(m[3]));
  return `${two(m[1])}/${two(m[2])}/${year}`;
}

/** The ISO date of a complete entry, or null when there is no such day. */
export function parsed(text: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const date = new Date(iso + "T00:00:00Z");
  return !Number.isNaN(+date) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

export const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
export const isoDay = (year: number, month: number, day: number) => `${year}-${two(month)}-${two(day)}`;
