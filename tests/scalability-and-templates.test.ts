import { describe, expect, it } from "vitest";
import { parts, splits } from "../src/lib/programs/training";
import { buildSyntheticManifest } from "./load/synthetic-generator.mjs";

describe("the workouts a new program starts with", () => {
  it("gives each kind the asked number of workouts, and a name or an empty one to fill", () => {
    expect(splits.map((s) => s.key)).toEqual(["full", "upper_lower", "push_pull", "free"]);
    for (const { key } of splits) for (const n of [1, 3, 8]) expect(parts(key, n)).toHaveLength(n);
    expect(parts("upper_lower", 4).map(([name]) => name).every(Boolean)).toBe(true);
    expect(parts("free", 2).map(([name]) => name).some(Boolean)).toBe(false);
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
