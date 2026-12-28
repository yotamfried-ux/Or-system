import { describe, expect, it, test } from "vitest";
import { applyBooking, bookingChange, daysText, holidays, hoursLines, hoursShort, minutesText, rangeText, runs, traineeLines, type Booking } from "@/lib/booking-rules";

const today = "2026-12-27";
const change = (now: Booking, input: unknown) => applyBooking(now, bookingChange.parse(input), today);

describe("one change leaves everything else as it was", () => {
  const now: Booking = { modes: { group: { capacity: 8 }, online: {}, personal: { min_interval_minutes: 30, horizon_days: 60 } }, exception_dates: ["2027-01-05"], approval_required: true, no_show: { auto_restrict_after: 3 }, session_minutes: 45 };
  it("how far ahead", () => expect(change(now, { type: "far", days: 14 })).toEqual({ ...now, modes: { ...now.modes, personal: { min_interval_minutes: 30, horizon_days: 14 } } }));
  it("no limit removes the rule and does not store a zero", () => expect(change(now, { type: "far", days: null })).toEqual({ ...now, modes: { ...now.modes, personal: { min_interval_minutes: 30 } } }));
  it("an old rule", () => expect(change(now, { type: "drop", rule: "min_interval_minutes" })).toMatchObject({ modes: { personal: { horizon_days: 60 } } }));
  it("the list of lengths", () => expect(change(now, { type: "lengths", lengths: [90, 45, 90, 50] })).toEqual({ ...now, session_lengths: [45, 50, 90] }));
  it("the usual length stays in the list", () => expect(change(now, { type: "lengths", lengths: [30, 60] })).toContain("הרגיל"));
  it("who moves", () => expect(change(now, { type: "mover", asks: false })).toEqual({ ...now, approval_required: false }));
});

test("working hours are sorted, and wrong ones are named", () => {
  const hours = (list: [string, string][]) => change({}, { type: "hours", hours: { "0": list } });
  expect(hours([["16:00", "24:00"], ["08:00", "12:00"]])).toEqual({ modes: { personal: { availability: { 0: [["08:00", "12:00"], ["16:00", "24:00"]] } } } });
  expect(hours([["12:00", "11:00"]])).toContain("אחרי שעת ההתחלה");
  expect(hours([["08:00", "12:00"], ["11:30", "13:00"]])).toContain("חופפות");
  expect(hours([["08:00", "12:00"], ["12:00", "13:00"]])).toBeTypeOf("object");
  // Without any hours there is no limit, instead of a week in which nothing is possible.
  expect(hours([])).toEqual({ modes: { personal: {} } });
  for (const list of [[["8:00", "12:00"]], [["24:01", "24:30"]], Array(7).fill(["08:00", "09:00"])]) expect(bookingChange.safeParse({ type: "hours", hours: { "0": list } }).success).toBe(false);
  expect(bookingChange.safeParse({ type: "hours", hours: { "7": [] } }).success).toBe(false);
});

test("closed days are a range, open again, and keep what reports still read", () => {
  const now = { exception_dates: ["2026-08-01", "2026-12-20", "2027-01-05"] };
  expect(change(now, { type: "close", from: "2027-01-04", to: "2027-01-06" })).toEqual({ exception_dates: ["2026-12-20", "2027-01-04", "2027-01-05", "2027-01-06"] });
  expect(change(now, { type: "open", from: "2027-01-05", to: "2027-01-05" })).toEqual({ exception_dates: ["2026-12-20"] });
  expect(change(now, { type: "close", from: "2027-01-06", to: "2027-01-04" })).toContain("אחרי הראשון");
  expect(change(now, { type: "close", from: "2026-12-26", to: "2026-12-28" })).toContain("מהיום");
  expect(change(now, { type: "close", from: "2027-01-01", to: "2028-06-01" })).toContain("עד שנה");
  expect(runs(["2027-01-05", "2027-01-04", "2027-01-09"])).toEqual([{ from: "2027-01-04", to: "2027-01-05" }, { from: "2027-01-09", to: "2027-01-09" }]);
});

test("the holidays of a year stand on their days, also Independence Day when it is moved", () => {
  const day = (list: ReturnType<typeof holidays>, name: string) => list.find((h) => h.name === name);
  const y = holidays("2026-12-27");
  expect(day(y, "פסח")?.from).toBe("2027-04-22"); expect(day(y, "שבועות")?.from).toBe("2027-06-11");
  expect(day(y, "ראש השנה")).toEqual({ name: "ראש השנה", from: "2027-10-02", to: "2027-10-03" }); expect(day(y, "יום כיפור")?.from).toBe("2027-10-11");
  expect(day(y, "יום העצמאות")?.from).toBe("2027-05-12");
  expect(day(holidays("2026-01-01"), "יום העצמאות")?.from).toBe("2026-04-22");
  expect(day(holidays("2025-01-01"), "יום העצמאות")?.from).toBe("2025-05-01");
  expect(day(holidays("2024-01-01"), "יום העצמאות")?.from).toBe("2024-05-14");
  expect(y).toHaveLength(8);
});

test("the sentences say the rule", () => {
  expect([60, 90, 120, 1440, 2880, 4320].map(minutesText)).toEqual(["שעה", "90 דקות", "שעתיים", "24 שעות", "48 שעות", "3 ימים"]);
  expect([7, 14, 30, 45].map(daysText)).toEqual(["שבוע", "שבועיים", "חודש", "45 ימים"]);
  const hours = { 0: [["07:00", "12:00"]], 1: [["07:00", "12:00"]], 3: [["16:00", "20:00"]] } as Record<string, [string, string][]>;
  expect(hoursLines(hours)).toEqual(["ראשון ושני: מ־07:00 עד 12:00", "שלישי: סגור", "רביעי: מ־16:00 עד 20:00", "חמישי עד שבת: סגור"]);
  expect(hoursShort(hours)).toBe("ימים ראשון ושני, רביעי"); expect(hoursShort()).toBe("בלי הגבלת שעות");
  expect(rangeText("2031-01-03", "2031-01-05")).toBe("3 עד 5 בינואר 2031"); expect(rangeText("2031-01-30", "2031-02-02")).toBe("30 בינואר עד 2 בפברואר 2031");
  const says = (rules: object, asks = false, signed = false) => traineeLines(rules, { asks, signed, hours: true }).join(" ");
  expect(says({})).toBe("אפשר להזיז אימון פרונטלי. המועד החדש נשמר מיד ומחכה לאישור של אור.");
  expect(says({ horizon_days: 14, min_lead_minutes: 120 })).toBe("אפשר להזיז אימון פרונטלי, עד שבועיים קדימה. המועד החדש נשמר מיד ומחכה לאישור של אור. המועד החדש צריך להיות לפחות בעוד שעתיים.");
  expect(says({ horizon_days: 14 }, true)).not.toContain("שבועיים");
  // Under the signed terms the 48 hours take the place of the notice.
  expect(says({ cancel_notice_minutes: 60 }, false, true)).not.toContain("לבטל עד");
  expect(says({ cancel_notice_minutes: 60 }, false, true)).toContain("48 השעות");
  expect(says({ cancel_notice_minutes: 60 })).toContain("לבטל עד שעה");
});

test("a length is a whole number of minutes from a quarter of an hour to four hours", () => {
  const ok = (lengths: unknown) => bookingChange.safeParse({ type: "lengths", lengths }).success;
  expect([[15], [240], [47, 60]].every(ok)).toBe(true);
  expect([[], [14], [241], [45.5], ["60"], Array.from({ length: 11 }, (_, i) => 20 + i)].some(ok)).toBe(false);
});
