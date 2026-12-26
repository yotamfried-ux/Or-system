import { beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { composeReminder, type ReminderContent } from "../src/server/reminders";
import { composeMoves } from "../src/server/move-mail";
import { verified } from "../src/server/credentials.mjs";
import { measureNow, presetOf, rhythmsFrom, rhythmText } from "../src/lib/rhythm";

const user = "10000000-0000-4000-8000-000000000001", id = "20000000-0000-4000-8000-000000000002";
const origin = "https://app.example.test", now = new Date("2026-12-28T08:00:00Z");
const compose = (...items: object[]) => composeReminder({ email: "a@example.test", user, items: items as ReminderContent["items"] }, origin, now);
const workout = (at: string, self = false) => ({ kind: "workout", id, at, self });
const change = (kind: string, more = {}) => ({ kind, id, was: "2026-12-30T16:00:00Z", wasTimed: true, at: "2026-12-31T17:00:00Z", timed: true, self: false, ...more });

describe("reminder e-mails", () => {
  beforeAll(() => { vi.stubEnv("SESSION_SECRET", "synthetic-secret-for-tests-only-0123456789"); return () => vi.unstubAllEnvs(); });

  it("names the day and the hour in Israel, and leads to the workout itself", () => {
    const mail = compose(workout("2026-12-29T16:00:00Z"));
    expect(mail.subject).toBe("יש לך אימון מחר בשעה 18:00");
    expect(mail.text).toContain("מחר, יום שלישי, 29.12 בשעה 18:00, יש לך אימון עם אור.");
    expect(mail.text.match(/^.*: https:.*$/m)![0]).toBe(`לפרטי האימון: ${origin}/app/workout/${id}`);
    expect(compose(workout("2026-12-28T16:00:00Z", true)).text).toContain("היום, יום שני, 28.12 בשעה 18:00, יש לך אימון.");
  });

  it("puts everything that waits in one message", () => {
    const mail = compose(workout("2026-12-29T16:00:00Z"), { kind: "checkin", id }, { kind: "weight" }, { kind: "photos" });
    expect(mail.subject).toBe("יש לך אימון מחר בשעה 18:00");
    for (const path of [`/app/workout/${id}`, `/app/checkin/${id}`, "/app/progress?part=measure"]) expect(mail.text).toContain(origin + path + "\n");
    expect(mail.text).not.toMatch(/משקל|היקפ/);
    expect(mail.text).toContain("הגיע גם הזמן למדידה ולתמונות התקדמות.");
    expect(compose({ kind: "circumferences" }).text).toContain("/app/progress?part=measure&tape=1");
    expect(compose({ kind: "photos" }).text).toContain("להוספת תמונות: ");
    expect(compose({ kind: "checkin", id }, { kind: "weight" }).subject).toBe("שני דברים קטנים מחכים לך");
  });

  it("carries a signed way out that is good for this only", () => {
    const mail = compose({ kind: "weight" });
    const code = decodeURIComponent(mail.text.match(/\/reminders#code=(\S+)/)![1]);
    expect(verified("reminders", code)).toBe(user);
    expect(verified("session", code)).toBeNull();
    expect(new URL(mail.unsubscribe!).searchParams.get("code")).toBe(code);
  });

  it("tells about changed workouts, one or many", () => {
    const moved = compose(change("moved"));
    expect(moved.subject).toBe("אור הזיזה את האימון שלך");
    expect(moved.text).toContain("האימון עם אור שהיה ביום רביעי, 30.12 בשעה 18:00 עבר ליום חמישי, 31.12 בשעה 19:00.");
    expect(moved.unsubscribe).toBeNull();
    const untimed = compose(change("moved", { wasTimed: false, timed: false, self: true })).text;
    expect(untimed).not.toContain("בשעה");
    const cancelled = compose(change("cancelled"));
    expect(cancelled.text).toContain("בוטל.");
    expect(cancelled.text).toContain(`${origin}/app/calendar`);
    const many = compose(...Array.from({ length: 11 }, () => change("cancelled")));
    expect(many.subject).toBe("אור ביטלה 11 אימונים שלך");
    expect(many.text.match(/בוטל\./g)).toHaveLength(8);
    expect(many.text).toContain("ועוד 3.");
  });
});

describe("how often something is measured", () => {
  it("shows older values in days with the same words", () => {
    expect([{ every: 7, unit: "day" }, { every: 2, unit: "week" }, { every: 30, unit: "day" }, { every: 3, unit: "month" }, { every: 10, unit: "day" }, { unit: "off" }].map((r) => rhythmText(r as never)))
      .toEqual(["פעם בשבוע", "פעם בשבועיים", "פעם בחודש", "כל 3 חודשים", "כל 10 ימים", "בלי תזכורת"]);
    expect(presetOf({ every: 10, unit: "day" })).toBe("other");
    expect(measureNow(["weight", "photos"])).toBe("הגיע הזמן למדוד משקל ולהוסיף תמונות");
  });
  it("accepts only possible intervals", () => {
    expect(rhythmsFrom({ weight: { every: 3, unit: "week" }, photos: { unit: "off" } })).toEqual({ weight: { every: 3, unit: "week" }, photos: { unit: "off" } });
    for (const bad of [{ weight: { every: 0, unit: "day" } }, { weight: { every: 13, unit: "month" } }, { weight: { every: 1.5, unit: "week" } }, { steps: { every: 1, unit: "day" } }, { weight: { every: 1, unit: "toString" } }]) expect(rhythmsFrom(bad)).toBeNull();
  });
});

describe("moves that wait for the coach", () => {
  const item = (name: string, id: string) => ({ id, name, was: "2026-12-30T16:00:00Z", at: "2026-12-31T17:00:00Z" });
  it("one request leads to the workout itself", () => {
    const mail = composeMoves({ email: "or@example.test", items: [item("נועה", id)] }, origin);
    expect(mail.subject).toBe("בקשה של נועה להעברת אימון");
    expect(mail.text).toContain("להעביר אימון מיום רביעי, 30.12 בשעה 18:00 ליום חמישי, 31.12 בשעה 19:00.");
    expect(mail.text).toContain(`${origin}/coach/calendar?w=2026-12-31&item=${id}\n`);
  });
  it("several stand in one mail, each with its own link", () => {
    const mail = composeMoves({ email: "or@example.test", items: Array.from({ length: 12 }, (_, i) => item(`n${i}`, `id${i}`)) }, origin);
    expect(mail.subject).toBe("12 בקשות להעברת אימון מחכות לך");
    expect(mail.text.match(/item=/g)).toHaveLength(10);
    expect(mail.text).toContain("ועוד 2.");
  });
  it("the trainee is told which time was not approved, and which one holds", () => {
    const mail = compose(change("moved", { declined: true }));
    expect(mail.subject).toBe("האימון שלך נשאר במועד הקודם");
    expect(mail.text).toContain("אור לא אישרה את המעבר ליום רביעי, 30.12 בשעה 18:00. האימון נשאר ביום חמישי, 31.12 בשעה 19:00.");
    const both = compose(change("moved", { declined: true }), change("moved"));
    expect(both.subject).toBe("אור עדכנה את האימונים שלך");
    expect(both.text).toContain("לא אישרה");
  });
});
