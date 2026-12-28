import { beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { composeReminder, type ReminderContent } from "../src/server/reminders";
import { composeGroups } from "../src/server/group-mail";
import { composeMoves } from "../src/server/move-mail";
import { verified } from "../src/server/credentials.mjs";
import { leadOf, leadsFrom, leadSample, leadsText, leadText } from "../src/lib/leads";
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
    expect(mail.text).toContain("מחר, יום שלישי, 29.12 בשעה 18:00, יש לך אימון פרונטלי.");
    expect(mail.text.match(/^.*: https:.*$/m)![0]).toBe(`לפרטי האימון: ${origin}/app/workout/${id}`);
    expect(compose(workout("2026-12-28T16:00:00Z", true)).text).toContain("היום, יום שני, 28.12 בשעה 18:00, יש לך אימון.");
  });

  it("names the day of a workout that is further away, and mentions one workout once", () => {
    const far = "2026-12-31T16:00:00Z", other = "30000000-0000-4000-8000-000000000003";
    const mail = compose(workout(far), workout(far));
    expect(mail.subject).toBe("יש לך אימון ביום חמישי, 31.12 בשעה 18:00");
    expect(mail.text.match(/18:00/g)).toHaveLength(1);
    const two = compose(workout("2026-12-28T16:00:00Z"), { ...workout(far), id: other });
    expect(two.subject).toBe("יש לך 2 אימונים");
    expect(two.text).toContain("לאימון של יום חמישי, 31.12 בשעה 18:00: ");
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
    expect(moved.text).toContain("האימון הפרונטלי שהיה ביום רביעי, 30.12 בשעה 18:00 עבר ליום חמישי, 31.12 בשעה 19:00.");
    expect(moved.unsubscribe).toBeNull();
    const untimed = compose(change("moved", { wasTimed: false, timed: false, self: true })).text;
    expect(untimed).not.toContain("בשעה");
    const cancelled = compose(change("cancelled"));
    expect(cancelled.text).toContain("בוטל.");
    expect(cancelled.text).toContain(`${origin}/app/program`);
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

describe("the times of reminders", () => {
  it("has one name for one time, and refuses what the database refuses", () => {
    expect([leadOf(60, "minute"), leadOf(180, "minute"), leadOf(45, "minute"), leadOf(24, "hour"), leadOf(3, "day")]).toEqual(["PT1H", "PT3H", "PT45M", "PT24H", "P3D"]);
    expect([leadOf(14, "minute"), leadOf(181, "minute"), leadOf(49, "hour"), leadOf(15, "day"), leadOf(1.5, "hour"), leadOf(NaN, "day")]).toEqual([null, null, null, null, null, null]);
    expect(leadsFrom(["PT2H", "P1D"])).toEqual(["P1D", "PT2H"]);
    expect(leadsFrom([])).toEqual([]);
    for (const bad of [null, "P1D", ["P1D", "P1D"], ["PT60M"], ["P01D"], [1], ["P1D", "P2D", "P3D", "P4D", "P5D", "P6D"]]) expect(leadsFrom(bad)).toBeNull();
  });
  it("says them in words", () => {
    expect(["P1D", "P2D", "P3D", "P11D", "P7D", "PT1H", "PT2H", "PT3H", "PT30M", "PT45M", "PT90M"].map(leadText))
      .toEqual(["יום לפני", "יומיים לפני", "3 ימים לפני", "11 יום לפני", "שבוע לפני", "שעה לפני", "שעתיים לפני", "3 שעות לפני", "חצי שעה לפני", "45 דקות לפני", "שעה וחצי לפני"]);
    expect(leadsText(["PT2H", "P1D"])).toBe("יום לפני, שעתיים לפני");
    expect(leadsText([])).toBe("בלי תזכורת");
  });
  it("shows an example that is true: the day, the hour and the night", () => {
    expect(["P1D", "P2D", "PT2H", "PT30M", "PT12H", "PT24H", "PT40H"].map((x) => Object.values(leadSample(x)).join(" ")))
      .toEqual(["09:00 מחר", "09:00 ", "16:00 היום", "17:30 היום", "20:00 מחר", "18:00 מחר", "20:00 "]);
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
    expect(mail.text).toContain("המעבר ליום רביעי, 30.12 בשעה 18:00 לא אושר. האימון נשאר ביום חמישי, 31.12 בשעה 19:00.");
    const both = compose(change("moved", { declined: true }), change("moved"));
    expect(both.subject).toBe("אור עדכנה את האימונים שלך");
    expect(both.text).toContain("לא אושר");
  });
});

describe("e-mails about group workouts", () => {
  const item = (kind: "asked" | "offered" | "declined" | "closed", more = {}) => ({ kind, group: id, label: "כוח", at: "2026-12-31T17:00:00Z", until: kind === "offered" ? "2026-12-30T18:00:00Z" : null, ...more });
  it("a request leads the coach to the workout, with the answers on it", () => {
    const mail = composeGroups({ email: "or@example.test", items: [item("asked", { name: "נועה" })] }, origin);
    expect(mail.subject).toBe("בקשה של נועה להצטרף לאימון קבוצתי");
    expect(mail.text).toContain(`${origin}/coach/calendar?w=2026-12-31&group=${id}\n`);
    expect(mail.text).toContain("המקום שמור");
  });
  it("an offer says until when the place is held, and leads to the list", () => {
    const mail = composeGroups({ email: "a@example.test", items: [item("declined"), item("offered")] }, origin);
    expect(mail.subject).toBe("התפנה מקום באימון קבוצתי");
    expect(mail.text).toContain("המקום שמור לך עד יום רביעי, 30.12 בשעה 20:00.");
    expect(mail.text).toContain(`לאישור או לוויתור: ${origin}/app/groups`);
    expect(mail.text).toContain("לא אושרה");
  });
  it("a cancelled workout ends the wait", () => {
    expect(composeGroups({ email: "a@example.test", items: [item("closed")] }, origin).subject).toBe("האימון הקבוצתי בוטל");
  });
});
