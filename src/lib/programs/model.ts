// Program builder model + validation mirroring publish_program_v1 / validate_set_prescription
// (supabase/migrations/20261130000300_training.sql). The server remains authoritative.
export type GroupType = "regular" | "superset" | "drop_set" | "giant_set";
export type SetRx = { reps: number | ""; rest_seconds: number | ""; rpe?: number | ""; rir?: number | ""; notes?: string };
export type ExerciseRx = { uid: string; exercise_id: string; name: string; sets: SetRx[] };
export type Group = { uid: string; type: GroupType; exercises: ExerciseRx[] };
export type Workout = { uid: string; key: string; name: string; classification: string; groups: Group[] };

export const classifications: [string, string][] = [
  ["full_body", "גוף מלא"], ["upper_body", "פלג גוף עליון"], ["lower_body", "פלג גוף תחתון"], ["push", "דחיפה"], ["pull", "משיכה"], ["legs", "רגליים"], ["cardio", "קרדיו"], ["mobility", "מוביליטי"], ["other", "אחר"],
];
export const groupLabels: Record<GroupType, string> = { regular: "תרגיל רגיל", superset: "סופר-סט", drop_set: "דרופ-סט", giant_set: "ג׳ייאנט-סט" };
export const groupRule: Record<GroupType, string> = { regular: "תרגיל אחד", superset: "בדיוק 2 תרגילים ברצף", drop_set: "תרגיל אחד עם 2 סטים לפחות", giant_set: "4 עד 12 תרגילים ברצף" };

export function groupProblem(g: Group): string | null {
  const n = g.exercises.length;
  if (g.type === "regular" && n !== 1) return "תרגיל רגיל כולל תרגיל אחד.";
  if (g.type === "drop_set" && n !== 1) return "דרופ-סט כולל תרגיל אחד.";
  if (g.type === "drop_set" && g.exercises[0] && g.exercises[0].sets.length < 2) return "בדרופ-סט צריך לפחות 2 סטים.";
  if (g.type === "superset" && n !== 2) return "סופר-סט כולל בדיוק 2 תרגילים.";
  if (g.type === "giant_set" && (n < 4 || n > 12)) return "ג׳ייאנט-סט כולל 4 עד 12 תרגילים.";
  return null;
}

export function setProblem(s: SetRx): string | null {
  if (s.reps === "" || !Number.isInteger(s.reps) || s.reps < 1 || s.reps > 1000) return "חזרות: מספר שלם בין 1 ל-1000";
  if (s.rest_seconds === "" || !Number.isInteger(s.rest_seconds) || s.rest_seconds < 0 || s.rest_seconds > 3600) return "מנוחה: 0 עד 3600 שניות";
  if (s.rpe !== undefined && s.rpe !== "" && (s.rpe < 1 || s.rpe > 10)) return "RPE בין 1 ל-10";
  if (s.rir !== undefined && s.rir !== "" && (!Number.isInteger(s.rir) || s.rir < 0 || s.rir > 20)) return "RIR בין 0 ל-20";
  if (s.notes && s.notes.length > 2000) return "הערה ארוכה מדי";
  return null;
}

export function validate(name: string, workouts: Workout[]): string[] {
  const errs: string[] = [];
  if (!name.trim()) errs.push("חסר שם לתוכנית.");
  if (!workouts.length) errs.push("צריך לפחות אימון אחד.");
  const keys = new Set<string>();
  for (const w of workouts) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(w.key)) errs.push(`מזהה אימון "${w.key}" לא תקין (אותיות לטיניות וספרות).`);
    if (keys.has(w.key)) errs.push(`המזהה ${w.key} מופיע פעמיים.`);
    keys.add(w.key);
    if (!w.name.trim()) errs.push(`לאימון ${w.key} חסר שם.`);
    if (!w.groups.length) errs.push(`באימון ${w.key} אין תרגילים.`);
    w.groups.forEach((g, i) => {
      const p = groupProblem(g); if (p) errs.push(`${w.key} · קבוצה ${i + 1}: ${p}`);
      for (const e of g.exercises) for (const s of e.sets) { const sp = setProblem(s); if (sp) { errs.push(`${w.key} · ${e.name}: ${sp}`); break; } }
    });
  }
  return [...new Set(errs)];
}

export function toPayload(workouts: Workout[]) {
  return workouts.map((w) => ({
    key: w.key, name: w.name.trim(), classification: w.classification,
    groups: w.groups.map((g) => ({ type: g.type, exercises: g.exercises.map((e) => ({ exercise_id: e.exercise_id, sets: e.sets.map((s) => {
      const out: Record<string, unknown> = { reps: Number(s.reps), rest_seconds: Number(s.rest_seconds) };
      if (s.rpe !== undefined && s.rpe !== "") out.rpe = Number(s.rpe);
      if (s.rir !== undefined && s.rir !== "") out.rir = Number(s.rir);
      if (s.notes?.trim()) out.notes = s.notes.trim();
      return out;
    }) })) })),
  }));
}

/** Converts a stored program version (published JSON) back into editable state. */
export function fromStored(workouts: { key: string; name: string; classification: string; groups: { type: GroupType; exercises: { exercise_id: string; display_name?: string; sets: SetRx[] }[] }[] }[], uid: () => string): Workout[] {
  return workouts.map((w) => ({ uid: uid(), key: w.key, name: w.name, classification: w.classification,
    groups: w.groups.map((g) => ({ uid: uid(), type: g.type, exercises: g.exercises.map((e) => ({ uid: uid(), exercise_id: e.exercise_id, name: e.display_name ?? "תרגיל", sets: e.sets.map((s) => ({ ...s })) })) })) }));
}
