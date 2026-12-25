import { describe, expect, it } from "vitest";
import { axis, change, chartFrom, chartMonths, periodText, readPeriod } from "../src/lib/business-report";

const today = "2026-12-25", of = (q: Parameters<typeof readPeriod>[0], day = today) => { const { from, to, before, error } = readPeriod(q, day); return error ?? [from, to, before.from, before.to].join(" "); };

describe("the periods of the overview", () => {
  it("compares with the same days before", () => {
    expect(of({})).toBe("2026-12-01 2026-12-25 2026-11-01 2026-11-25");
    expect(of({ period: "last" })).toBe("2026-11-01 2026-11-30 2026-10-01 2026-10-31");
    expect(of({ period: "quarter" })).toBe("2026-10-01 2026-12-25 2026-07-01 2026-09-25");
    expect(of({ period: "year" })).toBe("2026-01-01 2026-12-25 2025-01-01 2025-12-25");
    expect(of({ from: "2026-12-01", to: "2026-12-10" })).toBe("2026-12-01 2026-12-10 2026-11-21 2026-11-30");
  });
  it("ends a shorter month on its last day, across a year too", () => {
    expect(of({}, "2026-03-31")).toBe("2026-03-01 2026-03-31 2026-02-01 2026-02-28");
    expect(of({}, "2027-01-31")).toBe("2027-01-01 2027-01-31 2026-12-01 2026-12-31");
    expect(of({ period: "year" }, "2028-02-29")).toBe("2028-01-01 2028-02-29 2027-01-01 2027-02-28");
  });
  it("refuses dates that cannot be shown, and shows this month instead", () => {
    for (const [from, to, why] of [["2026-12-10", "2026-12-01", "אחרי"], ["2026-13-01", "2026-12-01", "אחרי"], ["2026-12-01", "2026-12-26", "עד היום"], ["2025-01-01", "2026-12-01", "שנה אחת"]])
      expect(readPeriod({ from, to }, today)).toMatchObject({ from: "2026-12-01", to: today, error: expect.stringContaining(why) });
    expect(readPeriod({ from: "2025-12-25", to: today }, today).error).toBeUndefined();
  });
  it("says the dates in words", () => {
    expect(periodText({ from: "2026-12-01", to: today })).toBe("1 עד 25 בדצמבר 2026");
    expect(periodText({ from: "2026-10-01", to: today })).toBe("1 באוקטובר עד 25 בדצמבר 2026");
    expect(periodText({ from: "2025-12-26", to: "2026-01-02" }, false)).toBe("26 בדצמבר 2025 עד 2 בינואר 2026");
    expect(periodText({ from: today, to: today })).toBe("25 בדצמבר 2026");
  });
  it("starts the chart where there is something to show", () => {
    expect(chartFrom(readPeriod({}, today), today)).toBe("2026-07");
    expect(chartFrom(readPeriod({ period: "year" }, today), today)).toBe("2026-01");
    expect(chartFrom(readPeriod({ from: "2025-12-26", to: "2026-01-05" }, today), today)).toBe("2026-01");
    const months = ["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"].map((month) => ({ month }));
    expect(chartMonths(months, "2026-06-04").map((m) => m.month)[0]).toBe("2026-06");
    expect(chartMonths(months, "2026-11-04")).toHaveLength(6);
    expect(chartMonths(months, null)).toHaveLength(6);
  });
});

it("draws the axis in round steps, from zero, and below it when more went back", () => {
  expect(axis([0, 7300])).toEqual({ min: 0, max: 8000, ticks: [0, 2000, 4000, 6000, 8000] });
  expect(axis([0])).toMatchObject({ min: 0 });
  for (const values of [[12], [950, 20], [123456], [-300, 1200], [-50], [0.4]]) {
    const a = axis(values);
    expect(a.min).toBeLessThanOrEqual(Math.min(0, ...values));
    expect(a.max).toBeGreaterThanOrEqual(Math.max(0, ...values));
    expect(a.ticks).toContain(0);
    expect(a.ticks.length).toBeLessThanOrEqual(7);
  }
});

it("says a change in words", () => {
  expect(change(5, 3, true)).toBe("2 יותר");
  expect(change(2, 3, true)).toBe("אחד פחות");
  expect(change(3, 3, true)).toBe("בלי שינוי");
  expect(change(3, 0, false)).toBe("אין נתונים להשוואה");
});
