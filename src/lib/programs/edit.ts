import { afterLetter, linked, letter, type ExerciseRx, type Group, type SetRx, type Workout, type Measure, numeric } from "./model";

// Changes to a draft. Each returns new workouts and never touches the ones it was given, so that every one can be undone.
export const uid = () => crypto.randomUUID();

/** Letters follow the order on the screen, also a letter that the name begins with. The identity of a workout does not change with them. */
export const lettered = (workouts: Workout[]) => workouts.map((w, i) => {
  const key = letter(i), rest = afterLetter(w.name, w.key);
  return w.key === key ? w : { ...w, key, name: rest === null ? w.name : `אימון ${key}${rest}` };
});
export const onWorkout = (workouts: Workout[], id: string, change: (w: Workout) => Workout) => workouts.map((w) => w.uid === id ? change(w) : w);
export const onDay = (w: Workout, day: number): Workout => ({ ...w, days: w.days?.includes(day) ? w.days.filter((d) => d !== day) : [...w.days ?? [], day].sort() });
export const onExercise = (workouts: Workout[], id: string, change: (e: ExerciseRx) => ExerciseRx) => workouts.map((w) => !w.groups.some((g) => g.exercises.some((e) => e.uid === id)) ? w
  : { ...w, groups: w.groups.map((g) => ({ ...g, exercises: g.exercises.map((e) => e.uid === id ? change(e) : e) })) });

export const shift = <T>(all: T[], from: number, to: number) => { if (from === to || to < 0 || to >= all.length || from < 0) return all; const next = [...all]; next.splice(to, 0, ...next.splice(from, 1)); return next; };
/** A copy is for another day, so it begins without one. */
export const copyWorkout = (w: Workout): Workout => ({ ...w, uid: uid(), id: uid(), days: undefined, groups: w.groups.map((g) => ({ ...g, uid: uid(), exercises: g.exercises.map((e) => ({ ...e, uid: uid(), sets: e.sets.map((s) => ({ ...s })) })) })) });
/** Puts something back where it was, or at the end when what stood around it is gone. */
export const putBack = <T extends { uid: string }>(all: T[], item: T, index: number) => all.some((x) => x.uid === item.uid) ? all : [...all.slice(0, index), item, ...all.slice(index)];

/** A group with other exercises in it. What is left of a row is still a row, or a single exercise. */
export const regroup = (g: Group, exercises: ExerciseRx[]): Group[] => exercises.length ? [{ ...g, exercises, type: exercises.length === 1 ? (g.exercises.length === 1 ? g.type : "regular") : linked(exercises.length) }] : [];
export const single = (e: ExerciseRx): Group => ({ uid: uid(), type: "regular", exercises: [e] });
/** Joins a group with the one after it, so that they are done in a row. */
export function join(groups: Group[], index: number): Group[] {
  const a = groups[index], b = groups[index + 1];
  if (!a || !b || a.exercises.length + b.exercises.length > 12) return groups;
  const exercises = [...a.exercises, ...b.exercises];
  return [...groups.slice(0, index), { ...a, type: linked(exercises.length), exercises }, ...groups.slice(index + 2)];
}
export const split = (groups: Group[], index: number) => groups.flatMap((g, i) => i === index ? g.exercises.map(single) : [g]);

/** The same number of sets keeps what was written in each; more sets continue the last one. */
export const withCount = (sets: SetRx[], n: number) => n < sets.length ? sets.slice(0, n) : [...sets, ...Array.from({ length: n - sets.length }, () => ({ ...sets[sets.length - 1] }))];

/** Another way to measure the same set. The number that was there is the start of the new one. */
export function measured(s: SetRx, by: Measure): SetRx {
  const { reps, reps_max, seconds, ...rest } = s;
  if (by === "seconds") return { ...rest, seconds: seconds ?? 30 };
  const from = reps ?? 10;
  return by === "range" ? { ...rest, reps: from, reps_max: reps_max ?? (numeric(from) ?? 8) + 2 } : { ...rest, reps: from };
}
