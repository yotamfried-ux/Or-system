import { describe, expect, it } from "vitest";
import { localDate, localMidnightUtc, localRangeToUtc, tzOffsetMinutes, weekRange } from "../src/lib/dates";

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
