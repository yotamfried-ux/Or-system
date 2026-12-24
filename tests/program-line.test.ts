import { describe, expect, it } from "vitest";
import { isUniform, prescriptionLine } from "../src/lib/programs/line";

describe("the line of an exercise", () => {
  const set = { reps: 8, rest_seconds: 120 };
  it("says the values once when all sets are the same", () => {
    expect(prescriptionLine([set, { reps: "8", rest_seconds: 120, rpe: "" }])).toBe("2 סטים · 8 חזרות · 120 שנ׳ מנוחה");
    expect(prescriptionLine([{ ...set, rpe: 8, notes: "לאט" }])).toBe("סט אחד · 8 חזרות · 120 שנ׳ מנוחה · RPE 8 · יש הערה");
  });
  it("never hides a difference", () => {
    const sets = [set, { reps: 12, rest_seconds: 120, rpe: 9 }];
    expect(isUniform(sets)).toBe(false);
    expect(prescriptionLine(sets)).toBe("2 סטים · 8–12 חזרות · 120 שנ׳ מנוחה · RPE שונה בין הסטים");
  });
});
