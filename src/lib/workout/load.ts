import "server-only";
import { supabaseServer } from "@/lib/supabase/server";
import { DataError } from "@/lib/supabase/must";

export type WorkoutSet = { ordinal: number; prescribedReps: number; restSeconds: number; rpe: number | null; rir: number | null; notes: string | null; weightKg: number | null; reps: number | null; completed: boolean };
export type WorkoutItem = {
  id: string; groupOrder: number; exerciseOrder: number; groupType: "regular" | "superset" | "drop_set" | "giant_set"; kind: "prescribed" | "bonus";
  exerciseId: string; prescribedExerciseId: string; name: string; instructions: string; sets: WorkoutSet[];
  previous: { at: string; sets: { ordinal: number; weightKg: number | null; reps: number | null }[] } | null;
  alternatives: { id: string; name: string }[]; video: { url: string } | null;
};
export type LoadedWorkout = {
  sessionId: string; calendarWorkoutId: string; state: "active" | "partial" | "completed"; revision: number;
  title: string; scheduledAt: string; items: WorkoutItem[]; bonuses: { exerciseId: string; name: string }[];
};

/**
 * Reads the canonical session for a calendar workout under RLS. Read-only: it
 * never opens a session (opening is an explicit trainee action, startWorkout).
 */
export async function loadWorkout(calendarWorkoutId: string): Promise<LoadedWorkout | { error: string } | { notStarted: true; title: string; scheduledAt: string }> {
  const supabase = await supabaseServer();
  const { data: session, error } = await supabase.from("workout_sessions").select("id, state, revision, relationship_id").eq("calendar_workout_id", calendarWorkoutId).maybeSingle();
  if (error) return { error: error.message };
  if (!session) {
    const { data: c } = await supabase.from("calendar_workouts").select("id, scheduled_at, workout_key, assignment_id, state").eq("id", calendarWorkoutId).maybeSingle();
    if (!c) return { error: "not_found" };
    return { notStarted: true, title: await nameFor(c.assignment_id, c.workout_key), scheduledAt: c.scheduled_at };
  }
  const s = session as unknown as { id: string; state: LoadedWorkout["state"]; revision: number; relationship_id: string };

  const [calR, itemsR, setsR] = await Promise.all([
    supabase.from("calendar_workouts").select("id, scheduled_at, workout_key, assignment_id").eq("id", calendarWorkoutId).single(),
    supabase.from("workout_items").select("id, group_order, exercise_order, group_type, kind, exercise_id, prescribed_exercise_id, display_name, instructions").eq("session_id", s.id).order("group_order").order("exercise_order"),
    supabase.from("workout_sets").select("item_id, ordinal, prescribed_reps, rest_seconds, rpe, rir, notes, weight_kg, reps, completed").eq("session_id", s.id).order("ordinal"),
  ]);

  for (const r of [calR, itemsR, setsR]) if (r.error) throw new DataError(r.error.code ?? "unknown");
  const cal = calR.data, items = itemsR.data, sets = setsR.data;
  const title = cal ? await nameFor(cal.assignment_id, cal.workout_key) : "האימון שלך";

  const exerciseIds = [...new Set((items ?? []).map((i) => i.prescribed_exercise_id))];
  const [{ data: alts }, { data: videos }, { data: bonuses }] = await Promise.all([
    exerciseIds.length ? supabase.from("exercise_alternatives").select("exercise_id, alternative_id").in("exercise_id", exerciseIds) : Promise.resolve({ data: [] as { exercise_id: string; alternative_id: string }[] }),
    exerciseIds.length ? supabase.from("exercise_videos").select("exercise_id, url, reviewed_at, withdrawn_at").in("exercise_id", exerciseIds) : Promise.resolve({ data: [] as { exercise_id: string; url: string; reviewed_at: string | null; withdrawn_at: string | null }[] }),
    supabase.from("trainee_bonuses").select("exercise_id").eq("relationship_id", s.relationship_id),
  ]);
  const altIds = [...new Set([...(alts ?? []).map((a) => a.alternative_id), ...(bonuses ?? []).map((b) => b.exercise_id)])];
  const { data: names } = altIds.length ? await supabase.from("exercises").select("id, name").in("id", altIds) : { data: [] as { id: string; name: string }[] };
  const nameOf = new Map((names ?? []).map((n) => [n.id, n.name]));

  const prior = await Promise.all((items ?? []).map(async (it) => {
    const { data } = await supabase.rpc("prior_exercise_performance_v1", { p_session_id: s.id, p_item_id: it.id });
    const rows = (data ?? []) as { past_at: string; set_ordinal: number; weight_kg: number | null; reps: number | null }[];
    return rows.length ? { at: rows[0].past_at, sets: rows.map((r) => ({ ordinal: r.set_ordinal, weightKg: r.weight_kg === null ? null : Number(r.weight_kg), reps: r.reps })) } : null;
  }));

  return {
    sessionId: s.id, calendarWorkoutId, state: s.state, revision: Number(s.revision), title, scheduledAt: cal?.scheduled_at ?? "",
    items: (items ?? []).map((it, i) => ({
      id: it.id, groupOrder: it.group_order, exerciseOrder: it.exercise_order, groupType: it.group_type as WorkoutItem["groupType"], kind: it.kind as WorkoutItem["kind"],
      exerciseId: it.exercise_id, prescribedExerciseId: it.prescribed_exercise_id, name: it.display_name, instructions: it.instructions,
      sets: (sets ?? []).filter((x) => x.item_id === it.id).map((x) => ({ ordinal: x.ordinal, prescribedReps: x.prescribed_reps, restSeconds: x.rest_seconds, rpe: x.rpe === null ? null : Number(x.rpe), rir: x.rir, notes: x.notes, weightKg: x.weight_kg === null ? null : Number(x.weight_kg), reps: x.reps, completed: x.completed })),
      previous: prior[i],
      alternatives: (alts ?? []).filter((a) => a.exercise_id === it.prescribed_exercise_id).map((a) => ({ id: a.alternative_id, name: nameOf.get(a.alternative_id) ?? "תרגיל חלופי" })),
      video: (() => { const v = (videos ?? []).find((x) => x.exercise_id === it.prescribed_exercise_id && x.reviewed_at && !x.withdrawn_at); return v ? { url: v.url } : null; })(),
    })),
    bonuses: (bonuses ?? []).map((b) => ({ exerciseId: b.exercise_id, name: nameOf.get(b.exercise_id) ?? "תרגיל בונוס" })),
  };
}

export async function nameFor(assignmentId: string, key: string) {
  const supabase = await supabaseServer();
  const { data: a } = await supabase.from("program_assignments").select("program_id, program_version").eq("id", assignmentId).maybeSingle();
  if (!a) return "האימון שלך";
  const { data: v } = await supabase.from("program_versions").select("workouts").eq("program_id", a.program_id).eq("version", a.program_version).maybeSingle();
  return (v?.workouts as { key: string; name: string }[] | undefined)?.find((x) => x.key === key)?.name ?? "האימון שלך";
}
