import { describe, expect, it } from "vitest";
import { categories, outline } from "../src/lib/programs/training";
import { buildSyntheticManifest } from "./load/synthetic-generator.mjs";

describe("training template outlines", () => {
  const sampleLibrary = [
    { id: "11111111-1111-4111-a111-111111111111", name: "סקוואט", category: "רגליים" },
    { id: "22222222-2222-4222-a222-222222222222", name: "לחיצת חזה", category: "חזה" },
    { id: "33333333-3333-4333-a333-333333333333", name: "חתירה", category: "גב" },
    { id: "44444444-4444-4444-a444-444444444444", name: "דדליפט", category: "רגליים" },
  ];

  it("populates starter exercise groups for all 10 categories when library is supplied", () => {
    expect(categories).toHaveLength(10);
    for (const cat of categories) {
      const w = outline(cat, sampleLibrary);
      expect(w.length).toBeGreaterThan(0);
      for (const workout of w) {
        expect(workout.groups.length).toBeGreaterThan(0);
        expect(workout.groups[0].exercises[0].exercise_id).toBeTruthy();
      }
    }
  });
});

describe("synthetic data generator determinism & scale targets", () => {
  it("produces identical deterministic manifests for the same seed and computes expected counts only", () => {
    const a = buildSyntheticManifest({ tier: "S0", seed: 20261214 });
    const b = buildSyntheticManifest({ tier: "S0", seed: 20261214 });
    expect(a.expectedCounts).toEqual(b.expectedCounts);
    expect(a.expectedFinancials).toEqual(b.expectedFinancials);
    expect(a.traineeCount).toBe(500);
    expect(a.expectedCounts.workout_sets).toBe(a.expectedCounts.calendar_workouts * 12);
  });
});
