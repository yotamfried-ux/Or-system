import { expect, it } from "vitest";
import { sharedNote } from "@/lib/workout/measure";

it("says a note once only when every one of several sets has it", () => {
  expect(sharedNote([{ notes: "גב ישר" }, { notes: "גב ישר" }])).toBe("גב ישר");
  for (const sets of [[], [{ notes: "גב ישר" }], [{ notes: "גב ישר" }, { notes: null }], [{ notes: null }, { notes: null }], [{ notes: "א" }, { notes: "ב" }]]) expect(sharedNote(sets)).toBeNull();
});
