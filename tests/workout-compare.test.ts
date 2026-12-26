import { describe, expect, it } from "vitest";
import { compare, isHeaviest, type Before, type DoneSet } from "../src/lib/workout/compare";

const set = (weightKg: number | null, reps: number | null, seconds: number | null = null): DoneSet => ({ weightKg, reps, seconds });
const before = (last: DoneSet[], weight: number | null = null, reps: number | null = null, seconds: number | null = null): Before => ({ last, weight, reps, seconds });

describe("a finished exercise beside the last time", () => {
  it("compares the heaviest set", () => {
    expect(compare([set(40, 8), set(42.5, 6)], before([set(40, 8)], 45))).toEqual({ text: "42.5 ק״ג, 2.5 ק״ג יותר מהפעם הקודמת", best: null });
    expect(compare([set(40, 8)], before([set(40, 8)], 45))?.text).toBe("40 ק״ג, כמו בפעם הקודמת");
    expect(compare([set(40, 9)], before([set(40, 8)], 45))?.text).toBe("40 ק״ג, חזרה אחת יותר מהפעם הקודמת");
    expect(compare([set(37.5, 8)], before([set(40, 8)], 45))?.text).toBe("37.5 ק״ג. בפעם הקודמת 40 ק״ג");
    expect(compare([set(0.3, 8)], before([set(0.1, 8)], 0.3))?.text).toContain("0.2 ק״ג יותר");
  });
  it("calls a weight the best only above everything that was saved", () => {
    expect(compare([set(46, 5)], before([set(40, 8)], 45))?.best).toBe("הכי כבד שלך בתרגיל הזה");
    expect(compare([set(45, 5)], before([set(40, 8)], 45))?.best).toBeNull();
    expect(compare([set(46, 5)], null)).toEqual({ text: "46 ק״ג", best: null });
    expect([isHeaviest(46, 45), isHeaviest(45, 45), isHeaviest(45, null), isHeaviest(null, 45)]).toEqual([true, false, false, false]);
  });
  it("uses repetitions or seconds without a weight", () => {
    expect(compare([set(null, 12)], before([set(null, 10)], null, 11))).toEqual({ text: "12 חזרות, 2 חזרות יותר מהפעם הקודמת", best: "הכי הרבה חזרות שלך בתרגיל הזה" });
    expect(compare([set(0, null, 40)], before([set(null, null, 45)], null, null, 45))).toEqual({ text: "40 שניות. בפעם הקודמת 45 שניות", best: null });
    expect(compare([set(null, 20)], before([set(20, 10)], 20, 12))?.best).toBeNull();
  });
  it("says nothing without a completed set", () => { expect(compare([], null)).toBeNull(); expect(compare([set(null, null)], null)).toBeNull(); });
});
