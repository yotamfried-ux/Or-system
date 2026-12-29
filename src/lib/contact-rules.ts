import { itemHref } from "./calendar";
import { wayOf } from "./price";
import { addDaysIso, formatDate, formatShortDate, localDate, workoutTime } from "./dates";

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

/** What or_private.situation_facts adds about one trainee. */
export type MoreFacts = {
  form: boolean; tier: string | null; begins: string | null; booked: { at: string; alone: boolean } | null;
  /** The declaration or the terms are not signed yet; a certificate is needed and none was attached. */
  unsigned: boolean; certificate: boolean;
  /** Open alerts, the newest first: [kind, dedupe key]. */
  alerts: [string, string | null][];
};
export type ContactFacts = {
  today: string; closed: string[];
  people: {
    id: string; name: string; joined: string; firstStart: string | null; start: string | null; until: string | null; next: boolean; sessions: number | null;
    /** [first day, day after the last one] */
    freezes: [string, string][];
    program: boolean; workouts: [string, boolean][]; lastDone: string | null; checkin: string | null; message: string | null; owedSince: string | null;
    later: Partial<Record<string, { until: string; set: string | null }>>;
    more?: MoreFacts;
  }[];
};
type Person = ContactFacts["people"][number];
export type Reason = { rule: Rule; text: string; days: number };
export type Contact = { id: string; name: string; reasons: Reason[]; href: string; action: string };

const DAY = 86400000;
const between = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const days = (n: number) => n === 1 ? "יום אחד" : n === 2 ? "יומיים" : n <= 10 ? `${n} ימים` : `${n} יום`;

/** Training with the coach needs no program. */
const needsProgram = (p: Person) => !p.program && !["personal", "group"].includes(p.more?.tier ?? "");

const chatOf = (id: string) => `/coach/messages/${id}`, cardOf = (id: string) => `/coach/clients/${id}`;
type Step = [href: string, action: string];
const steps = {
  membership: (id: string): Step => [cardOf(id) + "?tab=membership#term", "למסגרת"],
  open: (id: string): Step => [cardOf(id) + "?tab=membership#term", "פתיחת מסגרת"],
  program: (id: string): Step => [`/coach/programs/for/${id}`, "בניית תוכנית"],
  message: (id: string): Step => [chatOf(id), "שליחת הודעה"],
  answer: (id: string): Step => [chatOf(id), "לתשובה"],
  payment: (id: string): Step => [cardOf(id) + "?tab=membership#cpay-t", "לתשלום"],
  book: (id: string): Step => [`/coach/calendar?new=1&rel=${id}`, "שיבוץ אימון"],
};

/** Why to contact one trainee, the strongest reason first, without what was put off. */
function reasonsOf(p: Person, facts: ContactFacts, now: Date): Reason[] {
    const { today } = facts, closed = new Set(facts.closed);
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
      if (n >= LIMITS.setupDays) say("setup", n, `ההצטרפות לפני ${days(n)}, ${p.more?.form === false ? "ושאלון ההיכרות עוד לא מולא" : "ועוד אין מסגרת"}`);
    }
    if (active && !frozen) {
      const since = p.firstStart!, n = openDays(since);
      if (needsProgram(p)) { if (n >= LIMITS.setupDays) say("setup", n, `המסגרת התחילה לפני ${days(between(since, today))}, ועוד אין תוכנית אימון`); }
      else if (!p.lastDone && n >= LIMITS.firstWorkoutDays) say("setup", n, `המסגרת התחילה לפני ${days(between(since, today))}, ועוד לא נרשם אימון ראשון`);
    }
    if (!active && !p.next && p.until) {
      const n = between(p.until, today);
      if (n >= 0 && n <= LIMITS.endedDays) say("ended", n, n ? `המסגרת הסתיימה לפני ${days(n)} ולא נפתחה חדשה` : "המסגרת הסתיימה היום ולא נפתחה חדשה");
    }
    if (active && !frozen && !needsProgram(p) && p.lastDone && openDays(addDaysIso(p.start!, -1)) > LIMITS.newDays) {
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
    return reasons.filter(({ rule }) => {
      const l = p.later[rule];
      // A message that came after the pause started is a new one.
      return !(l && l.until > today && !(rule === "message" && l.set && p.message && Date.parse(p.message) > Date.parse(l.set)));
    }).sort((a, b) => RULES.indexOf(a.rule) - RULES.indexOf(b.rule));
}

/** The one thing to do about a reason. It lands on the place where it is done. */
function stepFor(p: Person, rule: Rule): Step {
  switch (rule) {
    case "message": return steps.answer(p.id);
    case "ended": case "ending": return steps.membership(p.id);
    case "payment": return steps.payment(p.id);
    case "setup": if (p.start === null) return p.more?.form === false ? steps.message(p.id) : steps.open(p.id);
      return needsProgram(p) ? steps.program(p.id) : steps.message(p.id);
    default: return steps.message(p.id);
  }
}

export function contactsNow(facts: ContactFacts, now = new Date()): Contact[] {
  const list = facts.people.map((p): Contact => {
    const reasons = reasonsOf(p, facts, now), [href, action] = stepFor(p, reasons[0]?.rule ?? "message");
    return { id: p.id, name: p.name, reasons, href, action };
  });
  return list.filter((c) => c.reasons.length).sort((a, b) =>
    RULES.indexOf(a.reasons[0].rule) - RULES.indexOf(b.reasons[0].rule) || b.reasons[0].days - a.reasons[0].days || b.reasons.length - a.reasons.length || a.name.localeCompare(b.name, "he"));
}

export const HOW_CONTACT = `מופיע כאן מי שמחכה לתשובה יותר מ־${LIMITS.messageHours} שעות, מי שהתחיל ועוד אין לו מסגרת, תוכנית או אימון ראשון, מי שלא רשם אימון הרבה יותר זמן מהרגיל אצלו, מי שפספס ${LIMITS.missedInRow} אימונים ברצף או מתאמן הרבה פחות מהרגיל, מי שלא מילא שאלון, מי שהמסגרת שלו הסתיימה או מסתיימת בתוך ${LIMITS.endingDays} יום, ומי שהתשלום שלו פתוח ${LIMITS.paymentDays} יום או יותר. ימי הקפאה וימים שסגרת בלוח לא נספרים.`;

/* ---- The present situation of one trainee: one sentence and, where there is one, the next step. */

/** `urgent` and `todo` wait for the coach, and are what "דורשות טיפול" counts. `wait` waits for the trainee. */
export type Situation = {
  id: string; name: string; key: string; tone: "urgent" | "todo" | "wait" | "ok"; text: string; href?: string; action?: string;
  /** What else is true, in the order of the contact list. */
  also: string[];
};
export const needsCoach = (s: Situation) => s.tone === "urgent" || s.tone === "todo";

export const slot = (at: Date | string) => `${formatDate(at, { weekday: "long", day: "numeric", month: "numeric" })} ${workoutTime(at)}`;
/** The open alerts that speak before anything else, in this order. The home page uses the same words and links. */
export const ALERTS: Record<string, (id: string, dedupe: string | null) => { text: string; step: Step; urgent?: boolean }> = {
  pain_reported: (id, key) => ({ urgent: true, text: "דיווח כאב פתוח", step: [`${cardOf(id)}?pain=${encodeURIComponent(subject(key))}#pain-${encodeURIComponent(subject(key))}`, "לצפייה בדיווח"] }),
  checkin_pain: (id, key) => ({ urgent: true, text: "דיווח כאב או פציעה בשאלון", step: [checkin(id, key), "לשאלון"] }),
  health_declared: (id) => ({ text: "סומנה תשובה ״כן״ בהצהרת הבריאות", step: [cardOf(id) + "?tab=membership#health", "לצפייה בהצהרה"] }),
  certificate_attached: (id) => ({ text: "צורף אישור רפואי", step: [cardOf(id) + "?tab=membership#health", "לצפייה באישור"] }),
  cancellation_requested: (id) => ({ text: "בקשה לסיים את המסגרת", step: [cardOf(id) + "?tab=membership#term", "למסגרת"] }),
  checkin_low_score: (id, key) => ({ text: "ציון 1–2 בשאלון המעקב", step: [checkin(id, key), "לשאלון"] }),
  chat_message: (id) => ({ text: "הודעה מחכה לתשובה", step: steps.answer(id) }),
  exercise_note: (id, key) => ({ text: "הערה על תרגיל מחכה לתשובה", step: [`/coach/messages/${id}?note=${encodeURIComponent(subject(key))}`, "לתשובה"] }),
  move_waiting: moveRequest, booking_moved: booking, booking_cancelled: booking,
  // group:<workout>:<time>:<request>
  group_asked: (_, key) => { const at = new Date(Number(key?.split(":")[2]) * 1000);
    return { text: `בקשה להצטרף לאימון קבוצתי: ${slot(at)}`, step: [`/coach/calendar?w=${localDate(at)}&group=${subject(key)}`, "לאישור"] }; },
};
/** Alerts that say the same as a rule of the contact list, and count only when that rule does not speak. */
const LATE: Record<string, { rule: Rule; text: string }> = {
  inactivity: { rule: "noWorkout", text: "ללא פעילות בתקופת המעקב" }, checkin_overdue: { rule: "checkin", text: "שאלון המעקב לא מולא במועד" },
};
function subject(key: string | null) { return key?.split(":")[1] ?? ""; }
function checkin(id: string, key: string | null) { return `${cardOf(id)}?tab=tracking&checkin=${encodeURIComponent(subject(key))}#cks-t`; }
function booking(_: string, key: string | null): { text: string; step: Step } {
  // booking:<workout>:<revision>:<old time>:<new time>
  const [from, to] = (key ?? "").split(":").slice(3).map((t) => new Date(Number(t) * 1000));
  if (!from) return { text: "אימון שינה מועד", step: ["/coach/calendar", "ללוח השנה"] };
  return { text: to ? `הזמן של אימון השתנה: מ${slot(from)} ל${slot(to)}` : `אימון בוטל: ${slot(from)}`, step: [itemHref(subject(key), to ?? from), "ללוח השנה"] };
}

/** The same alert while the new time waits for an answer. */
function moveRequest(id: string, key: string | null): { text: string; step: Step } {
  const [from, to] = (key ?? "").split(":").slice(3).map((t) => new Date(Number(t) * 1000));
  return to ? { text: `בקשה להעביר אימון: מ${slot(from)} ל${slot(to)}`, step: [itemHref(subject(key), to), "לאישור"] } : booking(id, key);
}

/** The first line that is true is the situation. `owner` may open a membership. */
export function situationOf(p: Person, facts: ContactFacts, owner: boolean, now = new Date()): Situation {
  const { today } = facts, more = p.more!, { id } = p;
  const reasons = reasonsOf(p, facts, now), active = p.start !== null, put = (rule: Rule) => (p.later[rule]?.until ?? "") > today;
  const frozen = p.freezes.find(([a, b]) => active && today >= a && today < b);
  const say = (key: string, tone: Situation["tone"], text: string, step?: Step | false): Situation => ({
    id, name: p.name, key, tone, text, ...(step ? { href: step[0], action: step[1] } : {}), also: reasons.filter((r) => r.rule !== key && r.text !== text).map((r) => r.text) });
  const reason = (...rules: Rule[]) => {
    const r = reasons.find((x) => rules.includes(x.rule));
    return r && say(r.rule, "todo", r.text, stepFor(p, r.rule));
  };
  const day = (at: string) => formatDate(at, { weekday: "long", day: "numeric", month: "numeric" });

  for (const kind of Object.keys(ALERTS)) {
    const open = more.alerts.find(([k]) => k === kind);
    if (kind === "chat_message") { const r = reason("message"); if (r) return r; }
    if (open) { const a = ALERTS[kind](id, open[1]); return say(kind === "chat_message" ? "message" : kind, a.urgent ? "urgent" : "todo", a.text, a.step); }
  }
  if (!active && !p.next) {
    if (p.firstStart === null) return more.form
      ? say("membership", put("setup") ? "wait" : "todo", reason("setup")?.text ?? "שאלון ההיכרות מולא, ועוד אין מסגרת", owner && steps.open(id))
      : say("form", reason("setup") ? "todo" : "wait", reason("setup")?.text ?? "הצטרפות חדשה, שאלון ההיכרות עוד לא מולא", steps.message(id));
    return reason("ended", "payment") ?? say("ended", "wait", `המסגרת הסתיימה ב־${formatShortDate(p.until!)}`, steps.membership(id));
  }
  const begins = more.begins ? `המסגרת מתחילה ב־${formatShortDate(more.begins)}` : "המסגרת עוד לא התחילה";
  if (needsProgram(p)) return say("program", put("setup") ? "wait" : "todo", reason("setup")?.text ?? (active ? "יש מסגרת, ועוד אין תוכנית אימון" : `${begins}, ועוד אין תוכנית אימון`), steps.program(id));
  // What the trainee has to bring first explains the rest, and becomes a matter for the coach when the rest starts to show.
  const waiting = reasons.length ? "todo" : "wait";
  if (more.unsigned) return say("unsigned", waiting, "ההצהרה או התקנון עוד לא נחתמו", steps.message(id));
  if (more.certificate) return say("certificate", waiting, "מחכים לאישור רפואי", [cardOf(id) + "?tab=membership#health", "להצהרת הבריאות"]);
  const why = reason(...RULES);
  if (why) return why;
  for (const [kind, x] of Object.entries(LATE)) if (more.alerts.some(([k]) => k === kind) && !put(x.rule)) return say(x.rule, "todo", x.text, steps.message(id));
  if (frozen) return say("frozen", "wait", `בהקפאה, חזרה ב־${formatShortDate(frozen[1])}`, steps.membership(id));
  // Who trains online gets the dates from the days of the program; who trains with the coach gets them in the calendar.
  if (!more.booked) return say("unbooked", "todo", active ? "לא נקבע אימון הבא" : `${begins}, ועוד לא נקבע אימון`, wayOf(more.tier) === "online" ? [`/coach/programs/for/${id}`, "בחירת ימים בתוכנית"] : steps.book(id));
  const time = workoutTime(more.booked.at), when = localDate(more.booked.at) === today ? `היום, ${time}` : `${day(more.booked.at)}, ${time}`;
  const past = p.workouts.filter(([d]) => d < today).at(-1);
  return say("booked", "ok", !p.lastDone ? `האימון הראשון: ${when}` : past && !past[1] ? `האימון האחרון לא נרשם. הבא: ${when}` : `הכול לפי התוכנית. האימון הבא: ${when}`,
    [`/coach/calendar?view=day&w=${localDate(more.booked.at)}${more.booked.alone ? "&way=online" : ""}`, "ללוח השנה"]);
}
