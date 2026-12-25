import { addDaysIso, formatShortDate } from "./dates";

/** Every threshold of the "who to contact" list. Days are calendar days in Israel. */
export const LIMITS = {
  /** An unanswered message counts after this many hours, and stops counting after this many days. */
  messageHours: 24, messageDays: 14,
  /** After joining: days without a membership or a program, and days without a first workout. */
  setupDays: 3, firstWorkoutDays: 7,
  endedDays: 60, endingDays: 14, endingSessions: 2,
  /** No recorded workout: this many times the trainee's own usual gap, inside these limits. */
  gapTimes: 2.5, gapMin: 7, gapMax: 21, gapWithoutSchedule: 10, gapFrom: 42,
  /** A membership that just started is not judged by workouts yet. */
  newDays: 7,
  missedInRow: 2, paymentDays: 14, checkinDays: 2,
  /** A drop: the last weeks against the trainee's own average before them. */
  dropWindow: 14, dropBase: 42, dropShare: 0.5, dropUsual: 3, dropLess: 2,
} as const;

/** The order is the order of urgency. */
export const RULES = ["message", "setup", "ended", "noWorkout", "missed", "ending", "payment", "checkin", "drop"] as const;
export type Rule = typeof RULES[number];

export type ContactFacts = {
  today: string; closed: string[];
  people: {
    id: string; name: string; joined: string; firstStart: string | null; start: string | null; until: string | null; next: boolean; sessions: number | null;
    /** [first day, day after the last one] */
    freezes: [string, string][];
    program: boolean; workouts: [string, boolean][]; lastDone: string | null; checkin: string | null; message: string | null; owedSince: string | null;
    later: Partial<Record<string, { until: string; set: string | null }>>;
  }[];
};
export type Reason = { rule: Rule; text: string; days: number };
export type Contact = { id: string; name: string; reasons: Reason[]; href: string; action: string };

const DAY = 86400000;
const between = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const days = (n: number) => n === 1 ? "יום אחד" : n === 2 ? "יומיים" : n <= 10 ? `${n} ימים` : `${n} יום`;

export function contactsNow(facts: ContactFacts, now = new Date()): Contact[] {
  const { today } = facts, closed = new Set(facts.closed);
  const list = facts.people.map((p): Contact => {
    const frozenOn = (d: string) => p.freezes.some(([a, b]) => d >= a && d < b);
    const off = (d: string) => closed.has(d) || frozenOn(d);
    /** Days on which a workout could be expected, after `from` and up to today. */
    const openDays = (from: string, to = today) => { let n = 0; for (let d = addDaysIso(from, 1); d <= to; d = addDaysIso(d, 1)) if (!off(d)) n++; return n; };
    const reasons: Reason[] = [], say = (rule: Rule, n: number, text: string) => reasons.push({ rule, days: n, text });
    const active = p.start !== null, frozen = active && frozenOn(today);

    if (p.message) {
      const hours = (now.getTime() - Date.parse(p.message)) / 3600000, n = Math.floor(hours / 24);
      if (hours >= LIMITS.messageHours && n <= LIMITS.messageDays) say("message", n, `הודעה בלי תשובה כבר ${days(Math.max(1, n))}`);
    }
    if (!active && !p.next && p.firstStart === null) {
      const n = between(p.joined, today);
      if (n >= LIMITS.setupDays) say("setup", n, `ההצטרפות לפני ${days(n)}, ועוד אין מסגרת`);
    }
    if (active && !frozen) {
      const since = p.firstStart!, n = openDays(since);
      if (!p.program) { if (n >= LIMITS.setupDays) say("setup", n, `המסגרת התחילה לפני ${days(between(since, today))}, ועוד אין תוכנית אימון`); }
      else if (!p.lastDone && n >= LIMITS.firstWorkoutDays) say("setup", n, `המסגרת התחילה לפני ${days(between(since, today))}, ועוד לא נרשם אימון ראשון`);
    }
    if (!active && !p.next && p.until) {
      const n = between(p.until, today);
      if (n >= 0 && n <= LIMITS.endedDays) say("ended", n, n ? `המסגרת הסתיימה לפני ${days(n)} ולא נפתחה חדשה` : "המסגרת הסתיימה היום ולא נפתחה חדשה");
    }
    if (active && !frozen && p.program && p.lastDone && openDays(addDaysIso(p.start!, -1)) > LIMITS.newDays) {
      const first = addDaysIso(today, -LIMITS.gapFrom), from = p.firstStart! > first ? p.firstStart! : first;
      const planned = p.workouts.filter(([d]) => d >= from && d < today && !off(d)).length;
      const limit = planned >= 2 ? Math.min(LIMITS.gapMax, Math.max(LIMITS.gapMin, Math.ceil(LIMITS.gapTimes * openDays(from) / planned))) : LIMITS.gapWithoutSchedule;
      const n = openDays(p.lastDone > p.start! ? p.lastDone : addDaysIso(p.start!, -1));
      if (n >= limit) say("noWorkout", n, `לא נרשם אימון כבר ${days(between(p.lastDone, today))}`);
    }
    if (active && !frozen) {
      let n = 0;
      for (const [d, done] of [...p.workouts].reverse()) {
        if (d >= today && !done || off(d)) continue;
        if (done || d < p.start!) break;
        n++;
      }
      if (n >= LIMITS.missedInRow) say("missed", n, `${n} אימונים ברצף שנקבעו ולא נרשמו`);
    }
    if (active && !p.next && p.until) {
      const n = between(today, p.until);
      if (n <= LIMITS.endingDays) say("ending", LIMITS.endingDays - n, n === 1 ? "המסגרת מסתיימת מחר" : `המסגרת מסתיימת בעוד ${days(n)}, ב־${formatShortDate(p.until)}`);
      else if (p.sessions !== null && p.sessions <= LIMITS.endingSessions)
        say("ending", 0, p.sessions === 0 ? "לא נותרו אימונים במסגרת" : p.sessions === 1 ? "נותר אימון אחד במסגרת" : `נותרו ${p.sessions} אימונים במסגרת`);
    }
    if (p.owedSince) {
      const n = between(p.owedSince, today);
      if (n >= LIMITS.paymentDays) say("payment", n, `תשלום פתוח כבר ${days(n)}`);
    }
    if (active && !frozen && p.checkin) {
      const n = openDays(p.checkin);
      if (n >= LIMITS.checkinDays) say("checkin", n, `שאלון המעקב מ־${formatShortDate(p.checkin)} עוד לא מולא`);
    }
    if (active && !frozen && p.firstStart! <= addDaysIso(today, -LIMITS.dropWindow - LIMITS.dropBase / 2) && !reasons.some((r) => r.rule === "noWorkout")) {
      const edge = addDaysIso(today, -LIMITS.dropWindow), base = addDaysIso(edge, -LIMITS.dropBase), from = p.firstStart! > base ? addDaysIso(p.firstStart!, -1) : base;
      const done = (a: string, b: string) => p.workouts.filter(([d, ok]) => ok && d > a && d <= b).length;
      const now2 = done(edge, today), openNow = openDays(edge), openThen = openDays(from, edge);
      // Closed and frozen days are taken out of both sides.
      const usual = openThen ? done(from, edge) / openThen * openNow : 0;
      if (openNow >= LIMITS.dropWindow / 2 && usual >= LIMITS.dropUsual && now2 <= usual * LIMITS.dropShare && usual - now2 >= LIMITS.dropLess)
        say("drop", 0, `${now2 === 1 ? "אימון אחד" : `${now2} אימונים`} בשבועיים האחרונים, לעומת כ־${Math.round(usual)} בדרך כלל`);
    }
    const shown = reasons.filter(({ rule }) => {
      const l = p.later[rule];
      // A message that came after the pause started is a new one.
      return !(l && l.until > today && !(rule === "message" && l.set && p.message && Date.parse(p.message) > Date.parse(l.set)));
    }).sort((a, b) => RULES.indexOf(a.rule) - RULES.indexOf(b.rule));
    const card = `/coach/clients/${p.id}`, chat = `/coach/messages/${p.id}`;
    const [href, action] = ({
      message: [chat, "לתשובה"], ended: [card + "?tab=membership", "למסגרת"], ending: [card + "?tab=membership", "למסגרת"], payment: [card + "?tab=membership#cpay-t", "לתשלום"],
      setup: !active ? [card + "?tab=membership", "פתיחת מסגרת"] : !p.program ? [card + "?tab=training#as-t", "שיוך תוכנית"] : [chat, "שליחת הודעה"],
      noWorkout: [chat, "שליחת הודעה"], missed: [chat, "שליחת הודעה"], checkin: [chat, "שליחת הודעה"], drop: [chat, "שליחת הודעה"],
    } as Record<Rule, [string, string]>)[shown[0]?.rule ?? "message"];
    return { id: p.id, name: p.name, reasons: shown, href, action };
  });
  return list.filter((c) => c.reasons.length).sort((a, b) =>
    RULES.indexOf(a.reasons[0].rule) - RULES.indexOf(b.reasons[0].rule) || b.reasons[0].days - a.reasons[0].days || b.reasons.length - a.reasons.length || a.name.localeCompare(b.name, "he"));
}

export const HOW_CONTACT = `מופיע כאן מי שמחכה לתשובה יותר מ־${LIMITS.messageHours} שעות, מי שהתחיל ועוד אין לו מסגרת, תוכנית או אימון ראשון, מי שלא רשם אימון הרבה יותר זמן מהרגיל אצלו, מי שפספס ${LIMITS.missedInRow} אימונים ברצף או מתאמן הרבה פחות מהרגיל, מי שלא מילא שאלון, מי שהמסגרת שלו הסתיימה או מסתיימת בתוך ${LIMITS.endingDays} יום, ומי שהתשלום שלו פתוח ${LIMITS.paymentDays} יום או יותר. ימי הקפאה וימים שסגרת בלוח לא נספרים.`;
