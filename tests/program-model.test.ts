import { describe, expect, it } from "vitest";
import { groupProblem, toPayload, validate, type Workout } from "../src/lib/programs/model";

const ex = (n: number, sets = 2) => Array.from({ length: n }, (_, i) => ({ uid: `e${i}`, exercise_id: `00000000-0000-4000-8000-00000000000${i}`, name: `ex${i}`, sets: Array.from({ length: sets }, () => ({ reps: 10 as const, rest_seconds: 60 as const })) }));

describe("program model mirrors server group rules", () => {
  it("enforces group sizes", () => {
    expect(groupProblem({ uid: "g", type: "superset", exercises: ex(2) })).toBeNull();
    expect(groupProblem({ uid: "g", type: "superset", exercises: ex(3) })).not.toBeNull();
    expect(groupProblem({ uid: "g", type: "giant_set", exercises: ex(3) })).not.toBeNull();
    expect(groupProblem({ uid: "g", type: "giant_set", exercises: ex(4) })).toBeNull();
    expect(groupProblem({ uid: "g", type: "drop_set", exercises: ex(1, 1) })).not.toBeNull();
    expect(groupProblem({ uid: "g", type: "drop_set", exercises: ex(1, 2) })).toBeNull();
  });
  it("rejects bad keys, duplicate keys and invalid sets", () => {
    const w: Workout = { uid: "w", key: "A", name: "A", classification: "full_body", groups: [{ uid: "g", type: "regular", exercises: [{ ...ex(1)[0], sets: [{ reps: 0, rest_seconds: 60 }] }] }] };
    expect(validate("P", [w]).join(" ")).toContain("חזרות");
    expect(validate("P", [{ ...w, key: "א" }]).join(" ")).toContain("לא תקין");
    expect(validate("", [w]).join(" ")).toContain("חסר שם");
  });
  it("keeps a decimal while it is typed and sends a number", () => {
    const w = (rpe: string): Workout => ({ uid: "w", key: "A", name: "A", classification: "full_body", groups: [{ uid: "g", type: "regular", exercises: [{ ...ex(1)[0], sets: [{ reps: "8", rest_seconds: "90", rpe }] }] }] });
    expect(validate("P", [w("8.")])).toEqual([]);
    for (const typed of ["8.5", "8,5"]) expect(toPayload([w(typed)])[0].groups[0].exercises[0].sets[0]).toEqual({ reps: 8, rest_seconds: 90, rpe: 8.5 });
    for (const bad of ["85", "x"]) expect(validate("P", [w(bad)]).join(" ")).toContain("RPE");
  });
  it("omits empty optionals in payload", () => {
    const w: Workout = { uid: "w", key: "A", name: " A ", classification: "full_body", groups: [{ uid: "g", type: "regular", exercises: [{ ...ex(1)[0], sets: [{ reps: 8, rest_seconds: 90, rpe: "", rir: 2, notes: " " }] }] }] };
    expect(toPayload([w])[0]).toEqual({ key: "A", name: "A", classification: "full_body", groups: [{ type: "regular", exercises: [{ exercise_id: "00000000-0000-4000-8000-000000000000", sets: [{ reps: 8, rest_seconds: 90, rir: 2 }] }] }] });
  });
});
