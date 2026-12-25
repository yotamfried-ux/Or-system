import { expect, test } from "vitest";
import { clock, closedParts, following, lanes, minuteOf, monthDays, shownHours, snap, span } from "@/lib/calendar";

test("an item ends on the same clock, also at midnight", () => {
  expect(span(minuteOf("10:15"), 90)).toBe("10:15–11:45");
  expect(span(minuteOf("23:30"), 60)).toBe("23:30–00:00");
});

test("a dragged item lands on a quarter of an hour inside the grid", () => {
  expect(clock(snap(608, 360, 1320))).toBe("10:15");
  expect(snap(100, 360, 1320)).toBe(360);
  expect(snap(1400, 360, 1320)).toBe(1305);
});

test("overlapping items stand side by side, and touching ones do not", () => {
  const item = (id: string, start: string, minutes: number) => ({ id, start: minuteOf(start), minutes });
  const at = lanes([item("a", "09:00", 60), item("b", "09:30", 60), item("c", "10:00", 60), item("d", "12:00", 60), item("e", "13:00", 30)]);
  expect(at.get("a")).toEqual({ lane: 0, of: 2 });
  expect(at.get("b")).toEqual({ lane: 1, of: 2 });
  expect(at.get("c")).toEqual({ lane: 0, of: 2 });
  expect(at.get("d")).toEqual({ lane: 0, of: 1 });
  expect(at.get("e")).toEqual({ lane: 0, of: 1 });
  // A long one keeps its neighbours together to its end.
  const long = lanes([item("a", "09:00", 180), item("b", "09:00", 30), item("c", "11:00", 30)]);
  expect([...long.values()].map((x) => x.of)).toEqual([2, 2, 2]);
});

test("the grid shows the working hours and whatever stands outside them", () => {
  expect(shownHours([])).toEqual({ from: 360, to: 1320 });
  expect(shownHours([], { 0: [["08:30", "14:00"]] })).toEqual({ from: 480, to: 840 });
  expect(shownHours([{ start: 345, minutes: 60 }, { start: 1410, minutes: 60 }])).toEqual({ from: 300, to: 1440 });
});

test("the parts outside the working hours are known by weekday, and a closed day has only such", () => {
  const hours = { 0: [["08:00", "12:00"], ["16:00", "20:00"]] as [string, string][] }; // 2026-12-27 is a Sunday
  expect(closedParts("2026-12-27", 360, 1320, hours, false)).toEqual([[360, 480], [720, 960], [1200, 1320]]);
  expect(closedParts("2026-12-28", 360, 1320, hours, false)).toEqual([[360, 1320]]);
  expect(closedParts("2026-12-27", 360, 1320, hours, true)).toEqual([[360, 1320]]);
  expect(closedParts("2026-12-27", 360, 1320, undefined, false)).toEqual([]);
});

test("the next workout follows the last one and starts again after the end", () => {
  const list = [{ key: "A" }, { key: "B" }];
  expect([following(list), following(list, "A"), following(list, "B"), following(list, "gone"), following([])]).toEqual(["A", "B", "A", "A", ""]);
});

test("a month stands in whole weeks from Sunday", () => {
  expect(monthDays("2026-12-15")).toHaveLength(35);
  expect(monthDays("2026-12-15")[0]).toBe("2026-11-29");
  expect(monthDays("2026-02-10")).toHaveLength(28);
  expect(monthDays("2027-01-01").at(-1)).toBe("2027-02-06");
});
