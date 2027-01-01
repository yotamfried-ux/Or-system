import { describe, expect, it } from "vitest";
import { averaged, comparedWith, dayText, monthText, strengthOf, strengthText, type StrengthMonth } from "../src/lib/progress";
import { firstStep, openSteps, roundOf, stepAfter, STEPS } from "../src/lib/measuring";

const today = "2026-12-26";
const month = (exercise_id: string, m: string, heaviest: number, last_on: string, last_weight: number, workouts = 1): StrengthMonth =>
  ({ exercise_id, name: exercise_id, month: m + "-01", heaviest, workouts, last_on, last_weight });

describe("strength by exercise", () => {
  it("sets the latest workout against the first of the two months before it", () => {
    const [press] = strengthOf([month("press", "2026-08", 6, "2026-12-23", 14), month("press", "2026-10", 9, "2026-12-23", 14, 3), month("press", "2026-11", 10, "2026-12-23", 14), month("press", "2026-12", 14, "2026-12-23", 14)]);
    expect(press).toEqual({ id: "press", name: "press", weight: 14, on: "2026-12-23", workouts: 6, earlier: { month: "2026-10-01", weight: 9 } });
    expect(strengthText(press, today)).toBe("באוקטובר היה 9");
  });
  it("after a long break it is the last month before it, with its year", () => {
    const [row] = strengthOf([month("row", "2025-03", 20, "2026-12-01", 15), month("row", "2025-05", 22.5, "2026-12-01", 15), month("row", "2026-12", 15, "2026-12-01", 15)]);
    expect(strengthText(row, today)).toBe("במאי 2025 היה 22.5");
  });
  it("looks across the turn of the year", () => {
    expect(strengthOf([month("a", "2025-11", 8, "2026-01-04", 9), month("a", "2026-01", 9, "2026-01-04", 9)])[0].earlier).toEqual({ month: "2025-11-01", weight: 8 });
  });
  it("says so when nothing changed, and when there is nothing to compare with", () => {
    const [same, once, twice] = strengthOf([month("once", "2026-12", 10, "2026-12-20", 10), month("same", "2026-11", 12, "2026-12-02", 12), month("same", "2026-12", 12, "2026-12-02", 12), month("twice", "2026-12", 10, "2026-12-19", 10, 2)]);
    expect([same.id, once.id, twice.id]).toEqual(["same", "once", "twice"]);
    expect([same, once, twice].map((s) => strengthText(s, today))).toEqual(["כמו בנובמבר", "האימון הראשון עם התרגיל, 20.12", "2 אימונים עד עכשיו"]);
  });
  it("has no rows without sets", () => expect(strengthOf([])).toEqual([]));
});

describe("body measurements", () => {
  const p = (date: string, value: number) => ({ date, value });
  it("compares with the start of the last three months, or with the last value before them", () => {
    expect(comparedWith([p("2026-05-01", 70), p("2026-09-26", 66.1), p("2026-10-03", 65.8), p("2026-12-23", 64.2)])).toEqual(p("2026-09-26", 66.1));
    expect(comparedWith([p("2025-01-01", 80), p("2026-02-01", 70), p("2026-12-23", 64)])).toEqual(p("2026-02-01", 70));
    expect(comparedWith([p("2026-12-23", 64)])).toBeNull();
    expect(comparedWith([])).toBeNull();
  });
  it("averages each value with the three before it", () => {
    expect(averaged([p("a", 60), p("b", 62), p("c", 64), p("d", 66), p("e", 100)]).map((x) => x.value)).toEqual([60, 61, 62, 63, 73]);
  });
  it("names the year only when it is another one", () => {
    expect([dayText("2026-09-06", today), dayText("2025-09-06", today), monthText("2026-10-01", today)]).toEqual(["6.9", "6.9.2025", "אוקטובר"]);
  });
});

describe("one round of measuring", () => {
  const row = (weight: number | null, circ: Record<string, number> = {}) => ({ measured_on: today, weight_kg: weight, steps: null, body_fat_percent: null, circumferences_cm: circ });
  const tape = STEPS.slice(1);
  it("asks only for what is due", () => {
    expect(roundOf(["weight"], undefined)).toEqual({ steps: ["weight"], saved: [], extra: false });
    expect(roundOf(["circumferences"], undefined).steps).toEqual(tape);
    expect(roundOf(["weight", "circumferences", "photos"], undefined).steps).toEqual(STEPS);
  });
  it("goes on the same day where it stopped, with the same count", () => {
    const first = roundOf(["circumferences"], row(64));
    expect([first.steps, first.saved, firstStep(first, [])]).toEqual([STEPS, ["weight"], 1]);
    // One circumference is enough for the schedule. The round is not over.
    const later = roundOf([], row(64, { chest: 90 }));
    expect([later.steps, later.extra, openSteps(later, ["waist"])]).toEqual([STEPS, false, ["abdomen", "hips", "thigh", "arm"]]);
    expect(firstStep(later, ["waist"])).toBe(3);
    expect(firstStep(later, [], "hips")).toBe(4);
    expect(stepAfter(later, 0, [])).toBe(2);
    expect(stepAfter(later, 6, ["waist", "abdomen", "hips", "thigh"])).toBeNull();
  });
  it("after a jump ahead it comes back to what is still open", () => {
    const round = roundOf(["weight", "circumferences"], undefined);
    expect(stepAfter(round, 5, ["weight", "chest"])).toBe(6);
    expect(stepAfter(round, 6, ["weight", "chest", "thigh"])).toBe(2);
    expect(stepAfter(round, 2, ["weight", "chest", "thigh", "arm", "abdomen", "hips"])).toBeNull();
    // A round that nobody was asked for ends too, when everything in it was handled.
    expect(stepAfter(roundOf([], undefined), 6, STEPS.slice(0, 6))).toBeNull();
  });
  it("a weight alone does not open the tape, and a finished day is finished", () => {
    expect(roundOf([], row(64)).extra).toBe(true);
    const full = roundOf([], row(64, Object.fromEntries(tape.map((k) => [k, 50]))));
    expect([full.extra, full.steps, openSteps(full, []), firstStep(full, []), stepAfter(full, 0, [])]).toEqual([true, STEPS, [], 0, 1]);
  });
  it("offers everything when nothing is due, without reminders, and by request", () => {
    expect(roundOf([], undefined)).toEqual({ steps: STEPS, saved: [], extra: true });
    expect(roundOf(null, undefined)).toEqual({ steps: STEPS, saved: [], extra: false });
    expect(roundOf(["weight"], undefined, { tape: true }).steps).toEqual(STEPS);
    expect(roundOf([], undefined, { tape: true }).steps).toEqual(tape);
  });
  it("when everything was skipped it can be opened again from the start", () => {
    const round = roundOf(["weight"], undefined);
    expect([openSteps(round, ["weight"]), firstStep(round, ["weight"])]).toEqual([[], 0]);
  });
});
