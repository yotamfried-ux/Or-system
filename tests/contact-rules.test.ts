import { describe, expect, it } from "vitest";
import { addDaysIso } from "../src/lib/dates";
import { contactsNow, LIMITS, needsCoach, RULES, situationOf, type ContactFacts, type MoreFacts, type Rule } from "../src/lib/contact-rules";

const today = "2026-12-25", at = (n: number) => addDaysIso(today, n), now = new Date(today + "T10:00:00Z");
type Person = ContactFacts["people"][number];
/** Twice a week, all of them recorded, a membership that goes on for months. */
const steady = (every = 4, days = 68): [string, boolean][] => Array.from({ length: Math.floor(days / every) }, (_, i) => [at(-1 - i * every), true] as [string, boolean]).reverse();
const person = (over: Partial<Person> = {}): Person => {
  const workouts = over.workouts ?? steady();
  return { id: "1", name: "א", joined: at(-120), firstStart: at(-120), start: at(-120), until: at(60), next: false, sessions: null, freezes: [], program: true,
    workouts, lastDone: workouts.filter((w) => w[1]).at(-1)?.[0] ?? null, checkin: null, message: null, owedSince: null, later: {}, ...over };
};
const run = (over: Partial<Person> = {}, closed: string[] = []) => contactsNow({ today, closed, people: [person(over)] }, now)[0]?.reasons ?? [];
const rules = (over: Partial<Person> = {}, closed: string[] = []) => run(over, closed).map((r) => r.rule);
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600000).toISOString();

describe("who to contact", () => {
  it("says nothing about a trainee who keeps to the plan", () => expect(rules()).toEqual([]));

  it("counts a message only after a day, and not for ever", () => {
    expect(rules({ message: hoursAgo(LIMITS.messageHours - 1) })).toEqual([]);
    expect(run({ message: hoursAgo(25) })[0]).toMatchObject({ rule: "message", text: "הודעה בלי תשובה כבר יום אחד" });
    expect(rules({ message: hoursAgo(24 * (LIMITS.messageDays + 1) + 1) })).toEqual([]);
  });

  it("names what is missing after joining, one thing at a time", () => {
    const none = { firstStart: null, start: null, until: null, program: false, workouts: [] };
    expect(rules({ ...none, joined: at(-2) })).toEqual([]);
    expect(run({ ...none, joined: at(-3) })[0].text).toContain("אין מסגרת");
    expect(rules({ ...none, joined: at(-9), next: true, firstStart: at(3) })).toEqual([]); // starts next week
    expect(rules({ firstStart: at(-2), start: at(-2), program: false, workouts: [] })).toEqual([]);
    expect(run({ firstStart: at(-3), start: at(-3), program: false, workouts: [] })[0].text).toContain("אין תוכנית אימון");
    expect(rules({ firstStart: at(-6), start: at(-6), workouts: [] })).toEqual([]);
    expect(run({ firstStart: at(-7), start: at(-7), workouts: [] })[0].text).toContain("אימון ראשון");
  });

  it("judges a pause in workouts by the trainee's own schedule", () => {
    // every 4 days: 10 days are 2.5 times the usual
    const upTo = (n: number, every: number): [string, boolean][] => Array.from({ length: 10 }, (_, i) => [at(-n - i * every), true] as [string, boolean]).reverse();
    expect(rules({ workouts: upTo(6, 2) })).toEqual([]);
    expect(rules({ workouts: upTo(12, 2) })).toContain("noWorkout");
    expect(rules({ workouts: upTo(12, 7) })).toEqual([]); // once a week: not long yet
    expect(rules({ workouts: upTo(LIMITS.gapMax, 7) })).toContain("noWorkout");
    expect(rules({ workouts: [], lastDone: at(-LIMITS.gapWithoutSchedule + 1) })).toEqual([]);
    expect(run({ workouts: [], lastDone: at(-LIMITS.gapWithoutSchedule) })[0].text).toBe("לא נרשם אימון כבר 10 ימים");
  });

  it("does not blame a new, a frozen or a holidaying trainee", () => {
    const old = { workouts: [] as [string, boolean][], lastDone: at(-30) };
    expect(rules(old)).toContain("noWorkout");
    expect(rules({ ...old, start: at(-5) })).toEqual([]);
    expect(rules({ ...old, freezes: [[at(-3), at(4)]] })).toEqual([]);
    expect(rules({ ...old, freezes: [[at(-25), at(-2)]] })).toEqual([]); // back for two days
    expect(rules({ ...old, lastDone: at(-12) }, Array.from({ length: 9 }, (_, i) => at(-10 + i)))).toEqual([]);
  });

  it("counts missed workouts in a row", () => {
    const base = steady().filter(([d]) => d < at(-8));
    expect(rules({ workouts: [...base, [at(-7), true], [at(-3), false]] })).toEqual([]);
    expect(run({ workouts: [...base, [at(-7), true], [at(-5), false], [at(-3), false]] })[0].text).toBe("2 אימונים ברצף שנקבעו ולא נרשמו");
    expect(rules({ workouts: [...base, [at(-7), false], [at(-5), true], [at(-3), false]] })).toEqual([]);
    expect(rules({ workouts: [...base, [at(-7), true], [at(-3), false], [today, false]] })).toEqual([]); // the day is not over
    expect(rules({ workouts: [...base, [at(-7), true], [at(-5), false], [at(-3), false]] }, [at(-5)])).toEqual([]);
  });

  it("knows an ending from an ended membership, and a next one", () => {
    expect(rules({ until: at(LIMITS.endingDays + 1) })).toEqual([]);
    expect(run({ until: at(1) })[0].text).toBe("המסגרת מסתיימת מחר");
    expect(rules({ until: at(5), next: true })).toEqual([]);
    expect(rules({ sessions: 3 })).toEqual([]);
    expect(run({ sessions: 1 })[0].text).toBe("נותר אימון אחד במסגרת");
    expect(rules({ start: null, until: at(-1) })).toEqual(["ended"]);
    expect(rules({ start: null, until: at(-1), next: true })).toEqual([]);
    expect(rules({ start: null, until: at(-LIMITS.endedDays - 1) })).toEqual([]);
  });

  it("waits before it mentions a payment or a questionnaire", () => {
    expect(rules({ owedSince: at(-LIMITS.paymentDays + 1) })).toEqual([]);
    expect(rules({ owedSince: at(-LIMITS.paymentDays) })).toEqual(["payment"]);
    expect(rules({ checkin: at(-1) })).toEqual([]);
    expect(rules({ checkin: at(-2) })).toEqual(["checkin"]);
    expect(rules({ checkin: at(-2) }, [at(-1)])).toEqual([]);
  });

  it("compares with the trainee's own habit, not with others", () => {
    const before = steady(3, 68).filter(([d]) => d <= at(-LIMITS.dropWindow));
    expect(run({ workouts: [...before, [at(-6), true]] })[0]).toMatchObject({ rule: "drop", text: "אימון אחד בשבועיים האחרונים, לעומת כ־5 בדרך כלל" });
    expect(rules({ workouts: [...before, [at(-11), true], [at(-8), true], [at(-2), true]] })).toEqual([]);
    expect(rules({ workouts: [...before, [at(-6), true]], firstStart: at(-30), start: at(-30) })).toEqual([]);
    const seldom = steady(9, 68).filter(([d]) => d <= at(-LIMITS.dropWindow));
    expect(rules({ workouts: [...seldom, [at(-2), true]] })).toEqual([]);
  });

  it("puts the strongest reason first, in the trainee and in the list", () => {
    const people = [person({ id: "pay", name: "ב", owedSince: at(-20) }), person({ id: "end", until: at(3), owedSince: at(-40) }),
      person({ id: "msg", message: hoursAgo(30), until: at(3) }), person({ id: "end2", until: at(9) })];
    const list = contactsNow({ today, closed: [], people }, now);
    expect(list.map((c) => c.id)).toEqual(["msg", "end", "end2", "pay"]);
    expect(list[0].reasons.map((r) => r.rule)).toEqual(["message", "ending"]);
    expect(list[0]).toMatchObject({ action: "לתשובה", href: "/coach/messages/msg" });
    const order = RULES as readonly Rule[];
    for (const c of list) expect([...c.reasons].sort((a, b) => order.indexOf(a.rule) - order.indexOf(b.rule))).toEqual(c.reasons);
  });

  it("puts one reason off without hiding another, and a newer message is new", () => {
    const later = { ending: { until: at(4), set: hoursAgo(1) } };
    expect(rules({ until: at(6), owedSince: at(-20), later })).toEqual(["payment"]);
    expect(rules({ until: at(6), later: { ending: { until: today, set: null } } })).toEqual(["ending"]);
    const paused = { message: { until: at(4), set: hoursAgo(40) } };
    expect(rules({ message: hoursAgo(50), later: paused })).toEqual([]);
    expect(rules({ message: hoursAgo(30), later: paused })).toEqual(["message"]);
  });
});

describe("the situation of a trainee", () => {
  const more = (over: Partial<MoreFacts> = {}): MoreFacts => ({ form: true, tier: "premium", begins: null, booked: { at: at(2) + "T05:30:00Z", alone: true }, unsigned: false, certificate: false, alerts: [], ...over });
  const now_ = (over: Partial<Person> = {}, extra: Partial<MoreFacts> = {}, owner = true) => {
    const p = { ...person(over), more: more(extra) };
    return situationOf(p, { today, closed: [], people: [p] }, owner, now);
  };
  const none = { firstStart: null, start: null, until: null, program: false, workouts: [], joined: today };

  it("follows a trainee from joining to training", () => {
    expect(now_(none, { form: false, tier: null, booked: null })).toMatchObject({ key: "form", tone: "wait", text: "הצטרפות חדשה, שאלון ההיכרות עוד לא מולא", href: "/coach/messages/1" });
    expect(now_(none, { tier: null, booked: null })).toMatchObject({ key: "membership", tone: "todo", action: "פתיחת מסגרת", href: "/coach/clients/1?tab=membership#term" });
    expect(now_(none, { tier: null, booked: null }, false).href, "only the owner opens one").toBeUndefined();
    const started = { firstStart: today, start: today, workouts: [], lastDone: null };
    expect(now_({ ...started, program: false }, { booked: null })).toMatchObject({ key: "program", tone: "todo", href: "/coach/programs/for/1" });
    expect(now_(started, { booked: null })).toMatchObject({ key: "unbooked", tone: "todo", text: "לא נקבע אימון הבא", href: "/coach/programs/for/1" });
    expect(now_(started, { tier: "personal", booked: null })).toMatchObject({ key: "unbooked", href: "/coach/calendar?new=1&rel=1" });
    expect(now_(started)).toMatchObject({ key: "booked", tone: "ok", text: "האימון הראשון: יום ראשון, 27.12, 07:30" });
    expect(now_()).toMatchObject({ key: "booked", tone: "ok", text: "הכול לפי התוכנית. האימון הבא: יום ראשון, 27.12, 07:30", href: `/coach/calendar?view=day&w=${at(2)}&way=online` });
    expect(now_({}, { booked: { at: today + "T15:00:00Z", alone: false } }).text).toContain("היום, 17:00");
  });

  it("does not ask for a program where workouts are with the coach", () => {
    expect(now_({ program: false }, { tier: "personal" })).toMatchObject({ key: "booked", tone: "ok" });
    expect(now_({ program: false }, { tier: "group", booked: null }).key).toBe("unbooked");
    expect(now_({ program: false }, { tier: "basic" }).key).toBe("program");
  });

  it("knows a membership that starts later, a freeze and an ended one", () => {
    const later = { ...none, firstStart: at(5), next: true };
    expect(now_(later, { begins: at(5), booked: null }).text).toBe("המסגרת מתחילה ב־30.12.2026, ועוד אין תוכנית אימון");
    expect(now_({ ...later, program: true }, { begins: at(5), booked: null }).text).toBe("המסגרת מתחילה ב־30.12.2026, ועוד לא נקבע אימון");
    expect(now_({ freezes: [[at(-2), at(6)]] }, { booked: null })).toMatchObject({ key: "frozen", tone: "wait", text: "בהקפאה, חזרה ב־31.12.2026" });
    expect(now_({ start: null, until: at(-3) }, { tier: null, booked: null })).toMatchObject({ key: "ended", tone: "todo" });
    expect(now_({ start: null, until: at(-90) }, { tier: null, booked: null })).toMatchObject({ key: "ended", tone: "wait", text: "המסגרת הסתיימה ב־26.9.2026" });
  });

  it("puts pain first, then what waits for an answer, then the rest", () => {
    const alerts: MoreFacts["alerts"] = [["chat_message", "chat-message:9"], ["checkin_low_score", "checkin-low-score:8"], ["pain_reported", "pain-report:7"]];
    expect(now_({ until: at(3) }, { alerts })).toMatchObject({ tone: "urgent", href: "/coach/clients/1?pain=7#pain-7", also: ["המסגרת מסתיימת בעוד 3 ימים, ב־28.12.2026"] });
    expect(now_({}, { alerts: alerts.slice(0, 2) })).toMatchObject({ key: "checkin_low_score", href: "/coach/clients/1?tab=tracking&checkin=8#cks-t" });
    expect(now_({ until: at(3) }, { alerts: alerts.slice(0, 1) })).toMatchObject({ key: "message", text: "הודעה מחכה לתשובה", href: "/coach/messages/1" });
    expect(now_({ message: hoursAgo(50) }, { alerts: alerts.slice(0, 1) }).text).toBe("הודעה בלי תשובה כבר יומיים");
    expect(now_({}, { alerts: [["checkin_overdue", null]] }).text).toBe("שאלון המעקב לא מולא במועד");
    expect(now_({}, { alerts: [["booking_moved", `booking:1:2:${Date.parse(at(1) + "T05:30:00Z") / 1000}:${Date.parse(at(3) + "T05:30:00Z") / 1000}`]] })).toMatchObject({ tone: "todo", href: `/coach/calendar?w=${at(3)}&item=1` });
  });

  it("says what the trainee has to bring, and turns to the coach when it holds up the rest", () => {
    expect(now_({}, { unsigned: true })).toMatchObject({ key: "unsigned", tone: "wait" });
    expect(now_({}, { certificate: true })).toMatchObject({ key: "certificate", tone: "wait", href: "/coach/clients/1?tab=membership#health" });
    expect(now_({ owedSince: at(-20) }, { unsigned: true })).toMatchObject({ key: "unsigned", tone: "todo", also: ["תשלום פתוח כבר 20 יום"] });
  });

  it("counts everybody who is in the contact list, and nobody after it was put off", () => {
    const cases: [Partial<Person>, Partial<MoreFacts>][] = [[{ ...none, joined: at(-4) }, { form: false, tier: null, booked: null }], [{ ...none, joined: at(-4) }, { tier: null, booked: null }],
      [{ firstStart: at(-8), start: at(-8), workouts: [] }, {}], [{ firstStart: at(-8), start: at(-8), workouts: [] }, { unsigned: true }], [{ until: at(3) }, {}], [{ sessions: 1 }, { tier: "personal" }],
      [{ owedSince: at(-20) }, { certificate: true }], [{ start: null, until: at(-90), owedSince: at(-90) }, { tier: null }], [{ workouts: [], lastDone: at(-30) }, {}], [{ checkin: at(-4) }, {}], [{ message: hoursAgo(30) }, {}],
      [{ freezes: [[at(-2), at(6)]], until: at(9) }, {}]];
    for (const [over, extra] of cases) {
      const p = { ...person(over), more: more(extra) }, facts = { today, closed: [], people: [p] }, listed = contactsNow(facts, now);
      expect(listed, JSON.stringify(over)).toHaveLength(1);
      expect(needsCoach(situationOf(p, facts, true, now)), JSON.stringify(over)).toBe(true);
    }
    expect(needsCoach(now_({ until: at(3), later: { ending: { until: at(5), set: null } } }))).toBe(false);
    expect(needsCoach(now_({ ...none, later: { setup: { until: at(5), set: null } } }, { tier: null }))).toBe(false);
  });

  it("never says that all is well without saying what is", () => {
    for (const s of [now_(), now_(none, { form: false, tier: null, booked: null })]) { expect(s.text).not.toBe("הכול בסדר"); expect(s.text.length).toBeLessThan(80); }
  });
});
