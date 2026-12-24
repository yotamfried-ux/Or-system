import { describe, expect, it } from "vitest";
import { addMonthsIso, ageOn, localDate, localMidnightUtc, localRangeToUtc, tzOffsetMinutes, weekRange } from "../src/lib/dates";

// Independent expectations: Israel is UTC+2 in winter and UTC+3 in summer; 2026 DST starts
// Friday 27 March (02:00 → 03:00) and ends Sunday 25 October (02:00 → 01:00).
describe("Asia/Jerusalem date helpers", () => {
  it("knows winter and summer offsets", () => {
    expect(tzOffsetMinutes(new Date("2026-01-15T12:00:00Z"))).toBe(120);
    expect(tzOffsetMinutes(new Date("2026-07-15T12:00:00Z"))).toBe(180);
  });
  it("local midnight is exact on ordinary, DST-start and DST-end days", () => {
    expect(localMidnightUtc("2026-12-02").toISOString()).toBe("2026-12-01T22:00:00.000Z");
    expect(localMidnightUtc("2026-07-01").toISOString()).toBe("2026-06-30T21:00:00.000Z");
    expect(localMidnightUtc("2026-03-27").toISOString()).toBe("2026-03-26T22:00:00.000Z");
    expect(localMidnightUtc("2026-03-28").toISOString()).toBe("2026-03-27T21:00:00.000Z");
    expect(localMidnightUtc("2026-10-25").toISOString()).toBe("2026-10-24T21:00:00.000Z");
    expect(localMidnightUtc("2026-10-26").toISOString()).toBe("2026-10-25T22:00:00.000Z");
  });
  it("range bounds are half-open local days", () => {
    expect(localRangeToUtc("2026-03-22", "2026-03-28")).toEqual({ from: "2026-03-21T22:00:00.000Z", to: "2026-03-28T21:00:00.000Z" });
  });
  it("23:30 local on the last day of a week stays in that week", () => {
    const w = weekRange(new Date("2026-12-05T21:30:00Z")); // Saturday 23:30 local
    expect(w.today).toBe("2026-12-05");
    expect(w.start).toBe("2026-11-29");
    expect(localDate("2026-12-05T21:30:00Z")).toBe("2026-12-05");
  });
});

import { localDateTimeUtc, addDaysIso, formatShortDate, greeting } from "../src/lib/dates";
describe("localDateTimeUtc", () => {
  it("18:00 in Jerusalem winter (UTC+2) is 16:00Z", () => expect(localDateTimeUtc("2026-12-10", "18:00").toISOString()).toBe("2026-12-10T16:00:00.000Z"));
  it("18:00 in Jerusalem summer (UTC+3) is 15:00Z", () => expect(localDateTimeUtc("2026-07-10", "18:00").toISOString()).toBe("2026-07-10T15:00:00.000Z"));
  it("adds days across a month end", () => expect(addDaysIso("2026-11-29", 3)).toBe("2026-12-02"));
});

describe("what people read", () => {
  it("greets by the hour in Israel, not the server's", () => {
    const at = (utc: string) => greeting(new Date(`2026-12-22T${utc}:00Z`)); // UTC+2
    expect([at("03:00"), at("09:59"), at("10:00"), at("15:10"), at("20:00"), at("23:30")])
      .toEqual(["בוקר טוב", "בוקר טוב", "צהריים טובים", "ערב טוב", "לילה טוב", "לילה טוב"]);
  });
  it("writes a stored calendar date the same way everywhere", () => expect(formatShortDate("2027-06-02")).toBe("2.6.2027"));
});

describe("age from a birth date", () => {
  it.each([["2002-08-15", "2026-08-14", 23], ["2002-08-15", "2026-08-15", 24], ["2002-08-15", "2026-12-24", 24],
    ["2004-02-29", "2027-02-28", 22], ["2004-02-29", "2027-03-01", 23], ["2027-01-01", "2026-12-24", null], ["0002-1", "2026-12-24", null]])(
    "%s on %s is %s", (birth, today, age) => expect(ageOn(birth, today)).toBe(age));
});

it("adds months like the database, also at the end of a month and over a year", () => {
  expect(addMonthsIso("2026-12-24", 1)).toBe("2027-01-24");
  expect(addMonthsIso("2027-01-31", 1)).toBe("2027-02-28");
  expect(addMonthsIso("2027-08-31", 6)).toBe("2028-02-29");
  expect(addMonthsIso("2026-11-30", 3)).toBe("2027-02-28");
});
