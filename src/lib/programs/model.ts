// Program builder model + validation mirroring snapshot_program_recipe / validate_set_prescription
// (supabase/migrations/20261227100000_exercise_measures.sql, 20261227110000_programs_for_a_trainee.sql). The server remains authoritative.
export type GroupType = "regular" | "superset" | "triset" | "drop_set" | "giant_set";
export type Typed = number | string;
/** Numbers stay as typed while editing ("8." is on its way to 8.5) and become numbers on sending.
 *  A set is measured in repetitions, in a range (`reps_max` too) or in seconds (`seconds` instead of `reps`). */
export type SetRx = { reps?: Typed; reps_max?: Typed; seconds?: Typed; rest_seconds: Typed; rpe?: Typed; rir?: Typed; notes?: string };
export type ExerciseRx = { uid: string; exercise_id: string; name: string; sets: SetRx[] };
export type Group = { uid: string; type: GroupType; exercises: ExerciseRx[] };
/** `id` stays with a workout for good, also when its letter or name changes: booked dates follow it.
 *  `days` are the weekdays on which the trainee does it alone, every week. 0 is Sunday. */
export type Workout = { uid: string; id?: string; key: string; name: string; classification: string; days?: number[]; groups: Group[] };
export type StoredWorkout = { id?: string; key: string; name: string; classification: string; days?: number[]; groups: { type: GroupType; exercises: { exercise_id: string; display_name?: string; sets: SetRx[] }[] }[] };
/** The weekdays as they are written on a button, and as they are said. */
export const weekdays: [string, string][] = [["א׳", "ראשון"], ["ב׳", "שני"], ["ג׳", "שלישי"], ["ד׳", "רביעי"], ["ה׳", "חמישי"], ["ו׳", "שישי"], ["ש׳", "שבת"]];
export const daysText = (days?: number[]) => !days?.length ? "" : `${days.length === 1 ? "יום" : "ימים"} ${[...days].sort().map((d) => weekdays[d][0]).join(", ")}`;
export type Measure = "reps" | "range" | "seconds";

export const MAX_WORKOUTS = 8, MAX_SETS = 50;
export const classifications: [string, string][] = [
  ["full_body", "גוף מלא"], ["upper_body", "פלג גוף עליון"], ["lower_body", "פלג גוף תחתון"], ["push", "דחיפה"], ["pull", "משיכה"], ["legs", "רגליים"], ["cardio", "קרדיו"], ["mobility", "מוביליטי"], ["other", "אחר"],
];
export const groupLabels: Record<GroupType, string> = { regular: "תרגיל רגיל", superset: "סופר-סט", triset: "שלושה ברצף", drop_set: "דרופ-סט", giant_set: "ג׳ייאנט-סט" };

export const letter = (i: number) => i < 26 ? String.fromCharCode(65 + i) : `W${i + 1}`;
/** Exercises that are done in a row are named after how many they are. */
export const linked = (n: number): GroupType => n === 1 ? "regular" : n === 2 ? "superset" : n === 3 ? "triset" : "giant_set";

export function groupProblem(g: Group): string | null {
  const n = g.exercises.length;
  if (g.type === "regular" && n !== 1) return "תרגיל רגיל כולל תרגיל אחד.";
  if (g.type === "drop_set" && n !== 1) return "דרופ-סט כולל תרגיל אחד.";
  if (g.type === "drop_set" && g.exercises[0] && g.exercises[0].sets.length < 2) return "בדרופ-סט צריך לפחות 2 סטים.";
  if (g.type === "superset" && n !== 2) return "סופר-סט כולל בדיוק 2 תרגילים.";
  if (g.type === "triset" && n !== 3) return "שלושה ברצף כולל בדיוק 3 תרגילים.";
  if (g.type === "giant_set" && (n < 4 || n > 12)) return "ג׳ייאנט-סט כולל 4 עד 12 תרגילים.";
  return null;
}

/** Null for an empty field, and NaN for what is not a plain number. */
export const numeric = (v: Typed | null | undefined) => { const text = String(v ?? "").trim(); return text === "" ? null : /^\d*[.,]?\d*$/.test(text) ? Number(text.replace(",", ".")) : NaN; };
/** A range written in one field, "8-12" or "8 עד 12": its two ends, the low one first. "8-" is only its beginning, and has no high end yet. */
export function typedRange(text: string): { reps: string; reps_max?: string } | null {
  const m = /^\s*(\d+)\s*(?:[-–—־−]|עד)\s*(\d*)\s*$/.exec(text);
  if (!m) return null;
  const [low, high] = Number(m[2]) < Number(m[1]) && m[2] ? [m[2], m[1]] : [m[1], m[2]];
  return high === "" ? { reps: low, reps_max: "" } : Number(low) === Number(high) ? { reps: low } : { reps: low, reps_max: high };
}
const has = (v: Typed | null | undefined) => v !== undefined && v !== null;
export const measureOf = (s: SetRx): Measure => has(s.seconds) ? "seconds" : has(s.reps_max) ? "range" : "reps";
const whole = (v: Typed | undefined, min: number, max: number) => { const n = numeric(v); return n !== null && Number.isInteger(n) && n >= min && n <= max; };

/** The first field of a set that cannot be sent as it is. */
export function wrongField(s: SetRx): [keyof SetRx, string] | null {
  if (has(s.seconds)) { if (!whole(s.seconds, 1, 3600)) return ["seconds", "שניות: מספר שלם בין 1 ל-3600"]; }
  else if (!whole(s.reps, 1, 1000)) return ["reps", "חזרות: מספר שלם בין 1 ל-1000"];
  else if (has(s.reps_max) && (!whole(s.reps_max, 1, 1000) || numeric(s.reps_max)! <= numeric(s.reps)!)) return ["reps_max", "טווח חזרות: המספר השני צריך להיות גדול מהראשון"];
  if (!whole(s.rest_seconds, 0, 3600)) return ["rest_seconds", "מנוחה: 0 עד 3600 שניות"];
  const rpe = numeric(s.rpe), rir = numeric(s.rir);
  if (rpe !== null && !(rpe >= 1 && rpe <= 10)) return ["rpe", "RPE בין 1 ל-10"];
  if (rir !== null && (!Number.isInteger(rir) || rir < 0 || rir > 20)) return ["rir", "RIR בין 0 ל-20"];
  if (s.notes && s.notes.length > 2000) return ["notes", "הערה ארוכה מדי"];
  return null;
}
export const setProblem = (s: SetRx) => wrongField(s)?.[1] ?? null;

export function validate(name: string, workouts: Workout[]): string[] {
  const errs: string[] = [];
  if (!name.trim()) errs.push("חסר שם לתוכנית.");
  if (!workouts.length) errs.push("צריך לפחות אימון אחד.");
  const keys = new Set<string>();
  for (const w of workouts) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(w.key)) errs.push(`מזהה אימון "${w.key}" לא תקין (אותיות לטיניות וספרות).`);
    if (keys.has(w.key)) errs.push(`המזהה ${w.key} מופיע פעמיים.`);
    keys.add(w.key);
    if (!w.groups.length) errs.push(`באימון ${w.key} אין תרגילים.`);
    w.groups.forEach((g, i) => {
      const p = groupProblem(g); if (p) errs.push(`${w.key} · קבוצה ${i + 1}: ${p}`);
      for (const e of g.exercises) for (const s of e.sets) { const sp = setProblem(s); if (sp) { errs.push(`${w.key} · ${e.name}: ${sp}`); break; } }
    });
  }
  return [...new Set(errs)];
}

/** What is left of a name that already begins with the workout's own letter ("אימון A · רגליים"), or null when it does not. */
export function afterLetter(name: string, key: string) {
  const start = `אימון ${key}`, text = name.trim();
  return text.startsWith(start) && !/^[\p{L}\p{N}_-]/u.test(text.slice(start.length)) ? text.slice(start.length) : null;
}
/** The name beside the letter, without saying the letter twice. */
export const besideLetter = (name: string, key: string) => afterLetter(name, key)?.replace(/^[\s·:,.–-]+/, "") || (afterLetter(name, key) === null && name.trim()) || `אימון ${key}`;

/** A workout without a name is called by its letter. Two with the same name get their letters, so that they can be told apart
 *  in the calendar and on the trainee's screens, which show the name alone. */
export function toPayload(workouts: Workout[]) {
  const twice = (w: Workout) => !!w.name.trim() && workouts.some((x) => x !== w && x.name.trim() === w.name.trim());
  return workouts.map((w) => ({
    ...(w.id ? { id: w.id } : {}), key: w.key, name: twice(w) ? `אימון ${w.key} · ${w.name.trim()}`.slice(0, 160) : w.name.trim() || `אימון ${w.key}`, classification: w.classification,
    ...(w.days?.length ? { days: [...w.days].sort() } : {}),
    groups: w.groups.map((g) => ({ type: g.type, exercises: g.exercises.map((e) => ({ exercise_id: e.exercise_id, sets: e.sets.map((s) => {
      const out: Record<string, unknown> = { rest_seconds: numeric(s.rest_seconds) };
      if (has(s.seconds)) out.seconds = numeric(s.seconds);
      else { out.reps = numeric(s.reps); if (has(s.reps_max)) out.reps_max = numeric(s.reps_max); }
      const rpe = numeric(s.rpe), rir = numeric(s.rir);
      if (rpe !== null) out.rpe = rpe;
      if (rir !== null) out.rir = rir;
      if (s.notes?.trim()) out.notes = s.notes.trim();
      return out;
    }) })) })),
  }));
}

/** Converts a stored program version (published JSON) back into editable state. */
export function fromStored(workouts: StoredWorkout[], uid: () => string): Workout[] {
  return workouts.map((w) => ({ uid: uid(), ...(w.id ? { id: w.id } : {}), key: w.key, name: w.name, classification: w.classification, ...(w.days?.length ? { days: [...w.days] } : {}),
    groups: w.groups.map((g) => ({ uid: uid(), type: g.type, exercises: g.exercises.map((e) => ({ uid: uid(), exercise_id: e.exercise_id, name: e.display_name ?? "תרגיל", sets: e.sets.map((s) => ({ ...s })) })) })) }));
}
