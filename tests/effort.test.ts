import { describe, expect, it } from "vitest";
import { effortOf, effortText, rowOf } from "../src/lib/workout/effort";
import { effortLine } from "../src/lib/programs/line";

describe("RPE in words", () => {
  it("says how many repetitions are left, also between two numbers", () => {
    const words = Object.fromEntries([10, 9.5, 9, 8.5, 8, 7.5, 7, 6.5, 6, 5, 4.5, 1].map((r) => [r, effortText(r).replace("בסוף הסט יש כוח לעוד ", "")]));
    expect(words).toEqual({ 10: "בסוף הסט אין כוח לעוד חזרה", 9.5: "חזרה אחת לכל היותר", 9: "חזרה אחת בערך", 8.5: "חזרה או שתיים", 8: "2 חזרות בערך", 7.5: "2 או 3 חזרות", 7: "3 חזרות בערך",
      6.5: "3 או 4 חזרות", 6: "4 עד 6 חזרות", 5: "4 עד 6 חזרות", 4.5: "קל, רחוק מהקצה", 1: "קל, רחוק מהקצה" });
    expect(effortText(8, true)).toBe("מאמץ של 8 מתוך 10");
  });
  it("finds the row of every value", () => expect([10, 9.5, 8, 7.5, 6.5, 4.5, 1].map((r) => rowOf(r).label)).toEqual(["10", "9", "8", "7", "5–6", "1–4", "1–4"]));
  it("is said once only when every set has it, and never hides a difference", () => {
    const of = (...all: (number | null)[]) => effortOf(all.map((rpe) => ({ rpe })));
    expect(of(null, null)).toBeNull();
    expect(of(8, 8)).toEqual({ label: "RPE 8", values: [8], same: true });
    expect(of(9, 7, 8)).toEqual({ label: "RPE 7–9", values: [7, 8, 9], same: false });
    expect(of(8, null)?.same).toBe(false);
  });
  it("stands in the program only when it was written", () => {
    expect([effortLine([{ rest_seconds: 60, reps: 8 }, { rest_seconds: 60, reps: 8, rpe: "" }]), effortLine([{ rest_seconds: 60, reps: 8, rpe: 7 }, { rest_seconds: 60, reps: 8, rpe: 9 }]), effortLine([{ rest_seconds: 60, reps: 8, rpe: 8 }, { rest_seconds: 60, reps: 8 }])]).toEqual(["", "RPE 7–9", "RPE שונה בין הסטים"]);
  });
});
