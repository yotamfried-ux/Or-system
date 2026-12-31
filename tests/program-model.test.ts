import { describe, expect, it } from "vitest";
import { copyWorkout, join, lettered, measured, onDay, putBack, regroup, split, withCount } from "../src/lib/programs/edit";
import { besideLetter, daysText, fromStored, groupProblem, numeric, toPayload, typedRange, validate, type Workout } from "../src/lib/programs/model";

const ex = (n: number, sets = 2) => Array.from({ length: n }, (_, i) => ({ uid: `e${i}`, exercise_id: `00000000-0000-4000-8000-00000000000${i}`, name: `ex${i}`, sets: Array.from({ length: sets }, () => ({ reps: 10 as const, rest_seconds: 60 as const })) }));

describe("program model mirrors server group rules", () => {
  it("enforces group sizes", () => {
    expect(groupProblem({ uid: "g", type: "superset", exercises: ex(2) })).toBeNull();
    expect(groupProblem({ uid: "g", type: "superset", exercises: ex(3) })).not.toBeNull();
    expect(groupProblem({ uid: "g", type: "triset", exercises: ex(3) })).toBeNull();
    expect(groupProblem({ uid: "g", type: "triset", exercises: ex(2) })).not.toBeNull();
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
  it("reads a range from one field, and takes nothing for a number that is not one", () => {
    for (const text of ["8-12", "8–12", "8 - 12", "8־12", "8 עד 12", "12-8"]) expect(typedRange(text), text).toEqual({ reps: "8", reps_max: "12" });
    expect(typedRange("8-")).toEqual({ reps: "8", reps_max: "" });
    expect(typedRange("8-8")).toEqual({ reps: "8" });
    for (const text of ["", "8", "8.5", "8-12-14", "-8", "קשה"]) expect(typedRange(text), text).toBeNull();
    expect([numeric(""), numeric(" 8 "), numeric("8,5"), numeric(7)]).toEqual([null, 8, 8.5, 7]);
    for (const text of ["קשה", "8-12", "1e2", "0x10", "-5", "."]) expect(numeric(text), text).toBeNaN();
    const w = (set: object): Workout => ({ uid: "w", key: "A", name: "A", classification: "other", groups: [{ uid: "g", type: "regular", exercises: [{ ...ex(1)[0], sets: [{ reps: "8", rest_seconds: "90", ...set }] }] }] });
    for (const set of [{ reps: "8-12" }, { reps: "8,5" }, { rest_seconds: "דקה" }, { rpe: "קשה" }, { rir: "אחת" }]) expect(validate("P", [w(set)]), JSON.stringify(set)).toHaveLength(1);
  });
  it("omits empty optionals in payload", () => {
    const w: Workout = { uid: "w", key: "A", name: " A ", classification: "full_body", groups: [{ uid: "g", type: "regular", exercises: [{ ...ex(1)[0], sets: [{ reps: 8, rest_seconds: 90, rpe: "", rir: 2, notes: " " }] }] }] };
    expect(toPayload([w])[0]).toEqual({ key: "A", name: "A", classification: "full_body", groups: [{ type: "regular", exercises: [{ exercise_id: "00000000-0000-4000-8000-000000000000", sets: [{ reps: 8, rest_seconds: 90, rir: 2 }] }] }] });
  });
  it("sends seconds or a range as they are, and never both", () => {
    const w = (set: Workout["groups"][number]["exercises"][number]["sets"][number]): Workout => ({ uid: "w", id: "00000000-0000-4000-8000-0000000000aa", key: "A", name: "", classification: "other", groups: [{ uid: "g", type: "regular", exercises: [{ ...ex(1)[0], sets: [set] }] }] });
    const sent = (set: Parameters<typeof w>[0]) => toPayload([w(set)])[0];
    expect(sent({ reps: "8", reps_max: "12", rest_seconds: "60" }).groups[0].exercises[0].sets[0]).toEqual({ reps: 8, reps_max: 12, rest_seconds: 60 });
    expect(sent({ seconds: "45", rest_seconds: 60 }).groups[0].exercises[0].sets[0]).toEqual({ seconds: 45, rest_seconds: 60 });
    expect(sent({ seconds: 45, rest_seconds: 60 })).toMatchObject({ id: "00000000-0000-4000-8000-0000000000aa", name: "אימון A" });
    expect(validate("P", [w({ reps: 12, reps_max: 8, rest_seconds: 60 })])).toHaveLength(1);
    expect(validate("P", [w({ seconds: 0, rest_seconds: 60 })])).toHaveLength(1);
    expect(validate("P", [w({ reps: 8, reps_max: 12, rest_seconds: 60 })])).toEqual([]);
  });
});

describe("changes to a draft", () => {
  const [a, b, c] = ex(3).map((e, i) => ({ ...e, uid: `x${i}` }));
  const single = (e: typeof a, type: "regular" | "drop_set" = "regular") => ({ uid: `g-${e.uid}`, type, exercises: [e] });
  it("joins two and then three, and takes them apart in order", () => {
    const two = join([single(a), single(b), single(c)], 0);
    expect(two.map((g) => [g.type, g.exercises.length])).toEqual([["superset", 2], ["regular", 1]]);
    const three = join(two, 0);
    expect(three.map((g) => g.type)).toEqual(["triset"]);
    expect(split(three, 0).map((g) => g.exercises[0].uid)).toEqual(["x0", "x1", "x2"]);
    expect(regroup(three[0], [a, b])[0].type).toBe("superset");
    expect(regroup(three[0], [a])[0].type).toBe("regular");
    expect(regroup(three[0], [])).toEqual([]);
  });
  it("keeps what differs between the sets when their number changes", () => {
    const sets = [{ reps: 8, rest_seconds: 60 }, { reps: 6, rest_seconds: 90 }];
    expect(withCount(sets, 3)).toEqual([...sets, sets[1]]);
    expect(withCount(sets, 1)).toEqual([sets[0]]);
  });
  it("goes from one measure to another without leaving traces", () => {
    expect(measured({ reps: 8, reps_max: 12, rest_seconds: 60 }, "seconds")).toEqual({ rest_seconds: 60, seconds: 30 });
    expect(measured({ reps: 8, rest_seconds: 60 }, "range")).toEqual({ rest_seconds: 60, reps: 8, reps_max: 10 });
    expect(measured({ reps: 8, reps_max: 12, rest_seconds: 60 }, "reps")).toEqual({ rest_seconds: 60, reps: 8 });
  });
  it("copies a workout with a new identity, and the letters follow the order", () => {
    const w: Workout = { uid: "w", id: "old", key: "A", name: "רגליים", classification: "legs", groups: [single(a, "drop_set")] };
    const all = lettered([w, copyWorkout(w)]);
    expect(all.map((x) => x.key)).toEqual(["A", "B"]);
    expect(all[1].id).not.toBe("old");
    expect(all[1].groups[0].exercises[0].uid).not.toBe("x0");
    expect(putBack([all[1]], w, 0).map((x) => x.id)).toEqual(["old", all[1].id]);
    expect(putBack(all, w, 0)).toHaveLength(2);
  });
  it("moves a letter that a name begins with, and leaves other names alone", () => {
    const w = (key: string, name: string): Workout => ({ uid: key, id: key, key, name, classification: "other", groups: [single(a)] });
    const all = lettered([w("B", "אימון B · גב"), w("A", "אימון Alpha"), w("C", "רגליים")]);
    expect(all.map((x) => x.name)).toEqual(["אימון A · גב", "אימון Alpha", "רגליים"]);
    expect(lettered([w("A", "אימון A"), { ...copyWorkout(w("A", "אימון A")) }]).map((x) => x.name)).toEqual(["אימון A", "אימון B"]);
  });
  it("says the letter once beside a letter, and tells equal names apart", () => {
    expect([["אימון A · רגליים וגב", "A"], ["אימון A", "A"], ["", "B"], ["גוף מלא", "C"], ["אימון Alpha", "A"]].map(([n, k]) => besideLetter(n, k))).toEqual(["רגליים וגב", "אימון A", "אימון B", "גוף מלא", "אימון Alpha"]);
    const w = (key: string, name: string): Workout => ({ uid: key, id: key, key, name, classification: "other", groups: [single(a)] });
    expect(toPayload([w("A", "גוף מלא"), w("B", "גוף מלא "), w("C", "רגליים")]).map((x) => x.name)).toEqual(["אימון A · גוף מלא", "אימון B · גוף מלא", "רגליים"]);
  });
  it("keeps the fixed days of a workout in the order of the week, and a copy begins without them", () => {
    const w: Workout = { uid: "w", id: "w", key: "A", name: "אימון A", classification: "other", groups: [{ uid: "g", type: "regular", exercises: ex(1).map((e) => ({ ...e, sets: [{ reps: 8, rest_seconds: 60 }] })) }] };
    const twice = onDay(onDay(onDay(w, 4), 0), 1);
    expect(twice.days).toEqual([0, 1, 4]);
    expect(onDay(twice, 1).days).toEqual([0, 4]);
    expect([undefined, [], [1], [4, 0]].map((d) => daysText(d))).toEqual(["", "", "יום ב׳", "ימים א׳, ה׳"]);
    expect(toPayload([twice])[0].days).toEqual([0, 1, 4]);
    expect(toPayload([w])[0]).not.toHaveProperty("days");
    expect(fromStored(toPayload([twice]) as never, () => "u")[0].days).toEqual([0, 1, 4]);
    expect(copyWorkout(twice).days).toBeUndefined();
  });
});
